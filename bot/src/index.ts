import { accessNotices } from './jobs/access-notices.js';
import { prepareTrainingLink, trainingMessages } from './jobs/training-dms.js';
import { donationReminders } from './jobs/donation-reminders.js';
import { processTrialMessages } from './jobs/trial-messages.js';
import "dotenv/config";
import { botFailure, failureRef, unreportedFailure } from "./lib/log.js";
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
import { GYM_TZ, localMinuteInstant, localWeekdayAndTime, ymdInTz } from "./lib/tz.js";
import { readBotConfig } from "./lib/config.js";
import { inactivityDue, isDue, localScheduleClaims, reminderDue, schedulerEnabled, summaryDue } from "./lib/schedule.js";
import { alertAdmins } from "./lib/notify.js";
import { autoReminder, todaysSession } from "./jobs/auto-reminder.js";
import { getWebhookInfo } from "./lib/telegram.js";
import { createAdminClient } from "./lib/supabase.js";
import { createBotMonitor, monitorStatusRoute } from "./lib/monitor-status.js";
import { createFrequentWebhookCheck, expectedWebhookUrl, webhookProblems } from "./lib/webhook-health.js";
import { lastPollSentAt, pollSlots, silenceAlertDue } from "./lib/silence-alert.js";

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
const startedAt = Date.now();
let lastUpdateAt: number | null = null;
let silenceAlertedPoll: number | null = null;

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
const scheduleBirthdayGreetings = createBirthdayScheduler();
const scheduleGroupPosts = createGroupPostScheduler();
const processFeedbackInvites = createFeedbackInviteWorker();
// Trainings already auto-reminded while this process runs (KTD12).
const remindedSessions = new Set<string>();
// The local day the inactivity check last ran in this process.
let lastInactivityRun: string | null = null;
let inactivityRetryAt = 0;
let inactivityAlertedOn: string | null = null;
const checkWebhookOften = createFrequentWebhookCheck({
  expectedUrl: expectedWebhookUrl(),
  read: getWebhookInfo,
  alert: alertAdmins,
});

// One alert per poll when no update arrives within 3 hours of it.
async function checkSilence(pollDays: number[], pollTime: string): Promise<void> {
  const now = Date.now();
  const slots = pollSlots(now, pollDays, pollTime);
  if (!slots.length) return;
  // An update after the newest poll already rules the alert out: skip the read.
  if (lastUpdateAt !== null && lastUpdateAt >= slots[0].sentAt) return;
  const rows = await readPollSessions(slots.map((slot) => slot.sessionDate), AbortSignal.timeout(10_000));
  const pollSentAt = lastPollSentAt(slots, rows);
  if (!silenceAlertDue({ now, startedAt, lastUpdateAt, pollSentAt, alertedPoll: silenceAlertedPoll })) return;
  silenceAlertedPoll = pollSentAt;
  await alertAdmins("⚠️ Botul n-a primit niciun mesaj de la Telegram în 3 ore de la sondaj. Verifică grupul și webhook-ul.");
}

// UTC on purpose: node-cron compares local clock times and, under the process
// TZ, skips the repeated hour after the autumn clock change. The jobs below
// still use the Chișinău calendar.
if (schedulerEnabled()) cron.schedule(
  "* * * * *",
  async () => {
    const tickStarted = performance.now();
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
      const cfg = read.config;
      if (!cfg.enabled) {
        if (monitorToken) void monitor.recordTick(read, configReadAt);
        return;
      }

      const localNow = new Date();
      const localToday = ymdInTz(localNow);
      const { weekday, hhmm } = localWeekdayAndTime(GYM_TZ, localNow);
      const claim = (action: string) => claimScheduledRun(localToday, hhmm, action);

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
        isDue(cfg.pollDays, cfg.pollTime, weekday, hhmm) &&
        localMinuteInstant(localToday, hhmm) === Math.floor(localNow.getTime() / 60_000) * 60_000 &&
        claim("poll")
      ) {
        const pollStarted = performance.now();
        void sendPoll()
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
      // summary, not the global schedule (R22, R23).
      const todayStarted = performance.now();
      const today = await todaysSession().catch((err) => {
        unreportedFailure("schedule.today_session", todayStarted, err);
        return null;
      });

      if (summaryDue(cfg, weekday, hhmm, today) && claim("summary")) {
        const summaryStarted = performance.now();
        void morningSummary()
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
      if (inactivityDue(hhmm, localToday, lastInactivityRun) && Date.now() >= inactivityRetryAt) {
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
        cfg.autoReminderEnabled &&
        reminderDue(today, hhmm, remindedSessions) &&
        claim("autorem")
      ) {
        remindedSessions.add(today!.id);
        const reminderStarted = performance.now();
        void autoReminder(cfg.reminderThreshold).catch((err) =>
          unreportedFailure("reminder.run_scheduled", reminderStarted, err),
        );
      }

      // Every 10 minutes: Telegram's delivery state and the silence after the poll.
      if (hhmm.endsWith("0")) {
        const deliveryStarted = performance.now();
        void checkWebhookOften(Date.now())
          .catch((err) => unreportedFailure("webhook.check_frequent", deliveryStarted, err));
        const silenceStarted = performance.now();
        void checkSilence(cfg.pollDays, cfg.pollTime)
          .catch((err) => unreportedFailure("alert.check_silence", silenceStarted, err));
      }

      // Weekly webhook self-check — Monday 09:05. Alerts only on problems.
      if (
        weekday === 1 &&
        hhmm === "09:05" &&
        claim("webhookcheck")
      ) {
        const checkStarted = performance.now();
        void (async () => {
          const info = await getWebhookInfo();
          const i = info.result;
          if (!info.ok || !i) {
            return alertAdmins("⚠️ Verificare webhook: nu am putut citi starea de la Telegram.");
          }
          const probs = webhookProblems(i, expectedWebhookUrl(), Date.now(), false);
          if (probs.length) {
            await alertAdmins(`⚠️ Webhook Telegram: ${probs.join("; ")}`);
          } else {
            console.log("[webhook-check] OK");
          }
        })().catch((err) => unreportedFailure("webhook.check", checkStarted, err));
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
