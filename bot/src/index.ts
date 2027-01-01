import { accessNotices } from './jobs/access-notices.js';
import { prepareTrainingLink, trainingMessages } from './jobs/training-dms.js';
import { donationReminders } from './jobs/donation-reminders.js';
import { processTrialMessages } from './jobs/trial-messages.js';
import "dotenv/config";
import { botEvent, botFailure, failureRef, unreportedFailure } from "./lib/log.js";
import { syncMemberships } from "./lib/membership.js";
import express from "express";
import cron from "node-cron";
import { handleUpdate, registerMemberMenu, registerOrganizerMenu } from "./webhook.js";
import { webhookRoute } from "./webhook-route.js";
import { organizerIds } from "./lib/organizers.js";
import { sendPoll, wasPollAccepted } from "./jobs/send-poll.js";
import { morningSummary } from "./jobs/morning-summary.js";
import { processCommands } from "./jobs/process-commands.js";
import { redrawStalePolls } from "./jobs/stale-polls.js";
import { inactivityAlert } from "./jobs/inactivity-alert.js";
import { createBirthdayScheduler } from "./jobs/birthday-greetings.js";
import { createGroupPostScheduler } from "./stats-features.js";
import { eventInGroup } from "./event-post.js";
import { memberMessages } from "./member-messages.js";
import { trainingFeedback } from "./training-feedback.js";
import { createFeedbackInviteWorker } from "./jobs/feedback-invites.js";
import { GYM_TZ, localMinuteInstant, localWeekdayAndTime, shiftLocalDate, ymdInTz } from "./lib/tz.js";
import { lastReadConfig, readBotConfig } from "./lib/config.js";
import { hhmm as hhmmOf } from "./lib/sessions.js";
import { inactivityDue, isDue, localScheduleClaims, missedMinutes, reminderDue, schedulerEnabled, summaryDue, tenMinuteClaims, tooLate } from "./lib/schedule.js";
import { alertAdmins } from "./lib/notify.js";
import { autoReminder, todaysSession } from "./jobs/auto-reminder.js";
import { getWebhookInfo } from "./lib/telegram.js";
import { createAdminClient } from "./lib/supabase.js";
import { createBotMonitor, monitorStatusRoute } from "./lib/monitor-status.js";
import { createFrequentWebhookCheck, createWeeklyWebhookCheck, expectedWebhookUrl } from "./lib/webhook-health.js";
import { createSilenceCheck } from "./lib/silence-alert.js";

const PORT = Number(process.env.PORT ?? 3000);
const monitorToken = process.env.BOT_MONITOR_TOKEN;
async function readPollSessions(dates: string[], signal: AbortSignal) {
  const { data, error } = await createAdminClient().from("training_sessions")
    .select("id, session_date, status, poll_message_id")
    .in("session_date", dates).abortSignal(signal);
  if (error) throw error;
  return data ?? [];
}
const monitor = createBotMonitor({
  schedulerEnabled: schedulerEnabled(),
  wasPollAccepted,
  readSessions: readPollSessions,
});
// The last update Telegram delivered in this process; the silence alert counts
// from the process start until the first one.
let lastUpdateAt: number | null = null;
const checkSilence = createSilenceCheck({
  startedAt: Date.now(),
  lastUpdateAt: () => lastUpdateAt,
  readSessions: readPollSessions,
  alert: alertAdmins,
});

// ── Webhook HTTP server ───────────────────────────────────────────────────────
// Telegram POSTs updates here. We verify the secret-token header. Successful /
// ignorable updates get 200; a TRANSIENT processing failure (e.g. DB write
// error) gets 500 so Telegram REDELIVERS the update — no vote is ever silently
// dropped. The attendance upsert is idempotent, so redelivery is safe.
const app = express();

app.get("/health", (_req, res) => {
  res.json({ ok: true, service: "parkgym-telegram-bot" });
});

app.get("/monitoring/status", monitorStatusRoute(monitorToken, monitor.status));

app.post("/telegram/webhook", ...webhookRoute(process.env.TELEGRAM_WEBHOOK_SECRET, handleUpdate, () => {
  lastUpdateAt = Date.now();
}));

app.listen(PORT, (error) => {
  // Express 5 hands a failed start (port taken) to this callback instead of
  // throwing. Rethrow it: the process must stop so that Railway restarts it.
  if (error) throw error;
  console.log(`[server] webhook listening on :${PORT}`);
  // The organizers' command menu (KTD13). Without a bot token (CI) there is
  // nothing to register.
  if (process.env.TELEGRAM_BOT_TOKEN) {
    void prepareTrainingLink();
    void registerMemberMenu();
    for (const id of organizerIds()) void registerOrganizerMenu(id);
  }
});

// ── Scheduled jobs — DB-driven (config editable from the gym-app admin UI) ────
// A single tick fires every minute (in GYM_TZ). It always drains the command
// queue; then, if the master switch is on, it reads the live bot_config row and
// today's training and runs whatever is due. Schedule changes therefore take
// effect within a minute, no redeploy needed. BOT_SCHEDULER=off skips the tick
// entirely (local rehearsal).
//
//   send-poll        — posts tomorrow's attendance poll (idempotent)
//   morning-summary  — DMs the organizers today's roster, with action buttons;
//                      also on a day with an extra training (summaryDue)
//   auto-reminder    — 2h before today's training, by its own start time
//                      (reminderDue), at most once per training
//   feedback-invites — processes confirmed invitations from admin independently
const claimScheduledRun = localScheduleClaims();
const claimTenMinutes = tenMinuteClaims(Date.now());
const skippedReminder = missedMinutes();
const skippedSummary = missedMinutes();
const scheduleBirthdayGreetings = createBirthdayScheduler();
const scheduleGroupPosts = createGroupPostScheduler();
const processFeedbackInvites = createFeedbackInviteWorker();
// Trainings already auto-reminded while this process runs (KTD12).
const remindedSessions = new Set<string>();
// The local day the inactivity check last ran in this process.
let lastInactivityRun: string | null = null;
let inactivityRetryAt = 0;
let inactivityAlertedOn: string | null = null;
let unreadSettingsAlerted = false;
// The day the organizers heard that its training can't be read.
let unreadTodayAlertedOn: string | null = null;
// Whether they heard about the reads failing now: one outage over midnight is one alert.
let unreadOutageAlerted = false;
// How long the reads fail before they hear it: a lost request or a short break
// passes by itself, and five minutes is still early for a reminder that goes two
// hours before the training.
const UNREAD_DAY_MINUTES = 5;

// Whether a claimed fixed-time job still runs. A dropped one leaves a log line
// and tells the organizers which job it was.
function stillInTime(operation: string, job: string, tickAt: number, trainingStartsAt: number | null = null): boolean {
  const why = tooLate(tickAt, Date.now(), trainingStartsAt);
  if (!why) return true;
  botEvent("warn", "scheduled_job_skipped", { operation, outcome: "skipped", reason: why });
  const reason = why === "late" ? "au trecut peste 10 minute de la ora lui" : "antrenamentul a început deja";
  void alertAdmins(`⚠️ Am sărit ${job} — ${reason}.`);
  return false;
}
const checkWebhookOften = createFrequentWebhookCheck({
  expectedUrl: expectedWebhookUrl(),
  read: getWebhookInfo,
  alert: alertAdmins,
});
const checkWebhookWeekly = createWeeklyWebhookCheck({
  expectedUrl: expectedWebhookUrl(),
  read: getWebhookInfo,
  alert: alertAdmins,
});

// UTC on purpose: node-cron compares local clock times and, under the process
// TZ, skips the repeated hour after the autumn clock change. The jobs below
// still use the Chișinău calendar.
if (schedulerEnabled()) cron.schedule(
  "* * * * *",
  async () => {
    const tickStarted = performance.now();
    const tickAt = Date.now();
    try {
      const feedbackStarted = performance.now();
      void processFeedbackInvites(process.env.TELEGRAM_GROUP_CHAT_ID)
        .catch((err) => unreportedFailure("feedback_invite.run_worker", feedbackStarted, err));

      // Always drain the command queue (kick, etc.), even if scheduling is off.
      const commandsStarted = performance.now();
      await processCommands().catch((err) => unreportedFailure("commands.drain", commandsStarted, err));

      // Website answers show in the group's poll within a minute.
      const staleStarted = performance.now();
      void redrawStalePolls().catch((err) => unreportedFailure("poll.redraw_stale", staleStarted, err));

      void accessNotices();
      void memberMessages.deliver();

      const trialStarted = performance.now();
      await processTrialMessages().catch((err) => unreportedFailure("trial.run_worker", trialStarted, err));
      const membershipStarted = performance.now();
      void syncMemberships().catch((err) => unreportedFailure("membership.sync", membershipStarted, err));
      const configReadAt = Date.now();
      const read = await readBotConfig();
      // What follows never goes by DEFAULT_CONFIG: after a failed read, the last
      // settings read decide, master switch included.
      const saved = lastReadConfig();
      if (saved && !saved.enabled) {
        claimTenMinutes(tickAt); // switched back on, the checks wait for the next slot
        if (monitorToken) void monitor.recordTick(read, configReadAt);
        return;
      }

      const localNow = new Date();
      const localToday = ymdInTz(localNow);
      const { hhmm } = localWeekdayAndTime(GYM_TZ, localNow);
      // The jobs with a fixed time (poll, summary, reminder, Monday check) go by
      // the minute and day the tick started in, so the waits above skip none.
      const tickDay = ymdInTz(new Date(tickAt));
      const { weekday, hhmm: tickMinute } = localWeekdayAndTime(GYM_TZ, new Date(tickAt));
      const claim = (action: string) => claimScheduledRun(tickDay, tickMinute, action);
      // With no settings read since the start, the jobs that depend on them wait,
      // and the organizers hear it once (any minute may be one of theirs).
      if (!saved && !unreadSettingsAlerted) {
        unreadSettingsAlerted = true;
        void alertAdmins("⚠️ Nu pot citi setările botului de la pornire. Cât nu le citesc, sondajul, raportul de dimineață, reminderul și verificarea de luni nu pleacă; un job dintre acestea al cărui minut trece între timp nu se mai trimite în ziua aceea. La fel așteaptă verificarea de inactivitate, alerta de liniște, urările de ziua de naștere, rezumatul lunar, reminderele pentru donații, mesajele private de antrenament, anunțul evenimentului și întrebările de feedback.")
          .then((given) => { if (!given) unreadSettingsAlerted = false; });
      }

      // Donation reminders and birthday posts require a known master-switch state.
      if (read.updatedAt !== null) {
        void prepareTrainingLink();
        void trainingMessages();
        void eventInGroup.tick(process.env.TELEGRAM_GROUP_CHAT_ID, hhmm);
        void trainingFeedback.ask();
        const donationStarted = performance.now();
        void donationReminders(process.env.TELEGRAM_GROUP_CHAT_ID)
          .catch(error => unreportedFailure('donations.worker', donationStarted, error));
        const birthdayStarted = performance.now();
        void scheduleBirthdayGreetings(process.env.TELEGRAM_GROUP_CHAT_ID, localToday, hhmm)
          .catch((error) => unreportedFailure("birthday.schedule", birthdayStarted, error));
        // On the 1st, last month's recap (from 10:00).
        const postsStarted = performance.now();
        void scheduleGroupPosts(process.env.TELEGRAM_GROUP_CHAT_ID, localToday, hhmm)
          .catch((error) => unreportedFailure("stats.schedule", postsStarted, error));
      }

      if (
        saved &&
        isDue(saved.pollDays, saved.pollTime, weekday, tickMinute) &&
        localMinuteInstant(tickDay, tickMinute) === Math.floor(tickAt / 60_000) * 60_000 &&
        claim("poll") &&
        stillInTime("schedule.poll", "sondajul automat", tickAt)
      ) {
        const pollStarted = performance.now();
        void sendPoll({ date: shiftLocalDate(tickDay, 1) })
          .then((r) => {
            if (!r.ok)
              void alertAdmins(`⚠️ Sondajul automat cere verificare — ${r.detail ?? "?"}`);
          })
          .catch((err) => {
            unreportedFailure("poll.run_scheduled", pollStarted, err);
            void alertAdmins("⚠️ Eroare la sondajul automat. Verifică grupul înainte de retrimitere.");
          });
      }

      // Today's training: a moved or extra one drives the reminder and the
      // summary, not the global schedule (R22, R23). Neither of them goes out
      // if that training started while the tick was waiting.
      const todayStarted = performance.now();
      const todayRead = await todaysSession(tickDay).catch((err) => {
        unreportedFailure("schedule.today_session", todayStarted, err);
        return { session: undefined, unread: true, unreadMinutes: 0 };
      });
      if (!todayRead.unreadMinutes) unreadOutageAlerted = false;
      if (
        todayRead.unreadMinutes >= UNREAD_DAY_MINUTES &&
        !unreadOutageAlerted &&
        (saved?.autoReminderEnabled || saved?.summaryDays.length) &&
        unreadTodayAlertedOn !== tickDay
      ) {
        unreadTodayAlertedOn = tickDay;
        unreadOutageAlerted = true;
        void alertAdmins("⚠️ Nu pot citi antrenamentul de azi de câteva minute. Cât nu-l citesc, reminderul automat și raportul de dimineață nu pot pleca; cele a căror oră trece între timp nu se mai trimit.")
          .then((given) => { if (!given) { unreadTodayAlertedOn = null; unreadOutageAlerted = false; } });
      }
      const today = todayRead.session ?? null;
      // A reminder or summary that was due while the day could not be read is told
      // at the first good read.
      const missed: [string, string | null][] = [
        ["Reminderul automat", skippedReminder(tickDay, tickMinute, todayRead.unread,
          (minute) => !!saved?.autoReminderEnabled && reminderDue(today, minute, remindedSessions))],
        ["Raportul de dimineață", skippedSummary(tickDay, tickMinute, todayRead.unread,
          (minute) => !!saved && summaryDue(saved, weekday, minute, today))],
      ];
      for (const [job, minute] of missed) {
        if (minute) void alertAdmins(`⚠️ ${job} n-a plecat — antrenamentul de azi nu s-a putut citi la ${minute}.`);
      }

      const trainingStartsAt = today?.status === "scheduled"
        ? localMinuteInstant(tickDay, hhmmOf(today.startsAt))
        : null;

      if (
        saved &&
        summaryDue(saved, weekday, tickMinute, today) &&
        claim("summary") &&
        stillInTime("schedule.summary", "raportul de dimineață", tickAt, trainingStartsAt)
      ) {
        const summaryStarted = performance.now();
        void morningSummary(tickDay)
          .then((r) => {
            if (!r.ok)
              void alertAdmins(`⚠️ Raportul de dimineață n-a plecat — ${r.detail ?? "?"}`);
          })
          .catch((err) => {
            const ref = failureRef("summary.run_scheduled", "bot", summaryStarted, err);
            void alertAdmins(`⚠️ Eroare la raportul de dimineață (cod ${ref}).`);
          });
      }

      // Inactivity alerts with action buttons — once a day from 09:00 local.
      // A failed run retries every 15 minutes the same day; the organizers hear
      // about it once a day.
      if (saved && inactivityDue(hhmm, localToday, lastInactivityRun) && Date.now() >= inactivityRetryAt) {
        lastInactivityRun = localToday;
        const started = performance.now();
        void inactivityAlert()
          .then((r) => {
            if (!r.ok) botFailure("alert.inactivity_config", "bot", started, null);
          })
          .catch((err) => {
            unreportedFailure("alert.run_inactivity", started, err);
            lastInactivityRun = null;
            inactivityRetryAt = Date.now() + 15 * 60_000;
            if (inactivityAlertedOn !== localToday) {
              inactivityAlertedOn = localToday;
              void alertAdmins("⚠️ Eroare la alertele de inactivitate. Reîncerc la 15 minute.");
            }
          });
      }

      // Auto-reminder 2h before today's training, if confirmations are still
      // below the configured threshold.
      if (
        saved?.autoReminderEnabled &&
        reminderDue(today, tickMinute, remindedSessions) &&
        claim("autorem") &&
        stillInTime("schedule.reminder", "reminderul automat", tickAt, trainingStartsAt)
      ) {
        const reminderStarted = performance.now();
        void autoReminder(saved.reminderThreshold, tickDay, { hhmm: tickMinute, reminded: remindedSessions })
          .then((r) => {
            if (r.unread) void alertAdmins(`⚠️ Reminderul automat n-a plecat — ${r.detail}.`);
          })
          .catch((err) => unreportedFailure("reminder.run_scheduled", reminderStarted, err));
      }

      // Every 10 minutes: Telegram's delivery state and the silence after the poll.
      if (claimTenMinutes(tickAt)) {
        const deliveryStarted = performance.now();
        void checkWebhookOften(Date.now())
          .catch((err) => unreportedFailure("webhook.check_frequent", deliveryStarted, err));
        if (saved) {
          const silenceStarted = performance.now();
          void checkSilence(Date.now(), saved.pollDays, saved.pollTime)
            .catch((err) => unreportedFailure("alert.check_silence", silenceStarted, err));
        }
      }

      // Weekly webhook self-check — Monday 09:05. Alerts only on problems.
      if (
        saved &&
        weekday === 1 &&
        tickMinute === "09:05" &&
        claim("webhookcheck") &&
        stillInTime("schedule.webhook_weekly", "verificarea de luni a webhook-ului", tickAt)
      ) {
        const checkStarted = performance.now();
        void checkWebhookWeekly().catch((err) => unreportedFailure("webhook.check", checkStarted, err));
      }
      if (monitorToken) void monitor.recordTick(read, configReadAt);
    } catch (err) {
      unreportedFailure("schedule.tick", tickStarted, err);
    }
  },
  { timezone: "UTC" },
);

console.log(
  schedulerEnabled()
    ? `[cron] DB-driven scheduler running (tz=${GYM_TZ}, tick=1m)`
    : "[cron] off (BOT_SCHEDULER=off): webhook only, no ticks, no queue",
);
