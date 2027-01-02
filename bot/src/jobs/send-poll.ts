import { withTrainingLink } from './training-dms.js';
import { createAdminClient } from "../lib/supabase.js";
import { botEvent, botFailure, observeTelegram } from "../lib/log.js";
import { alertAdmins } from "../lib/notify.js";
import { sendMessage } from "../lib/telegram.js";
import { localMinuteInstant, todayInTz, tomorrowInTz } from "../lib/tz.js";
import {
  buildPollText,
  dayLabel,
  effectiveWording,
  pollHeader,
  pollKeyboard,
  pollTitleFor,
  type PollWording,
} from "../lib/poll-text.js";
import { getBotConfig } from "../lib/config.js";
import { hhmm, type UnsavedPoll } from "../lib/sessions.js";
import { pollPosted, pollReplaced, shownDay } from "../lib/poll-drawn.js";

// A database write can fail after Telegram confirms delivery. Keep evidence
// for active sessions across all callers (cron, admin queue, organizer chat).
// `accepted`: Telegram has confirmed a poll of this session. `at` and
// `confirmed`: when the latest send ended, and whether it was confirmed.
const pollDeliveries = new Map<string, { sessionId: string; accepted: boolean; confirmed: boolean; at: number }>();
// An organizer reads this as it is, instead of the failed step's code.
export const UNCONFIRMED = "livrare neconfirmată. Verifică grupul înainte de retrimitere";

export function wasPollAccepted(date: string, sessionId?: string): boolean {
  const evidence = pollDeliveries.get(date);
  return evidence?.accepted === true && (sessionId === undefined || evidence.sessionId === sessionId);
}

function rememberDelivery(date: string, sessionId: string, confirmed: boolean): void {
  const accepted = confirmed || wasPollAccepted(date, sessionId);
  pollDeliveries.set(date, { sessionId, accepted, confirmed, at: Date.now() });
  const today = todayInTz();
  for (const day of pollDeliveries.keys()) if (day < today) pollDeliveries.delete(day);
}

// ── Polls the database has no id for ────────────────────────────────────────
// The admin's SQL queues a cancel or reactivation notice only for a day with a
// saved id. Until then the group hears of either from the bot, or not at all.

interface Unlisted {
  sessionId: string;
  confirmed: boolean; // Telegram said it arrived, so there is a poll to point to
  toldCancelled: boolean; // what the group last read about the day
  savedCancelled?: boolean; // what the day was when the id got saved, still untold
}

const unlisted = new Map<string, Unlisted>(); // by day

function noteUnlisted(date: string, sessionId: string, confirmed: boolean): void {
  const before = unlisted.get(date);
  const same = before?.sessionId === sessionId ? before : undefined;
  unlisted.set(date, { sessionId, confirmed: confirmed || !!same?.confirmed, toldCancelled: !!same?.toldCancelled });
}

export const unlistedPoll = (date: string): Unlisted | undefined => unlisted.get(date);
export const forgetUnlisted = (date: string): void => { unlisted.delete(date); };
export function unlistedDays(): string[] {
  for (const day of unlisted.keys()) if (day < todayInTz()) unlisted.delete(day);
  return [...unlisted.keys()];
}
// Whether the day's poll may be in the group, or get there, with no saved id.
export const pollPending = (date: string): boolean => underWay.has(date) || unlisted.has(date);
export const sendUnderWay = (date: string): boolean => underWay.has(date);
export async function sendSettled(date: string): Promise<void> {
  for (let send = underWay.get(date); send; send = underWay.get(date)) await send.catch(() => {});
}

export const pendingDays = (): string[] => [...underWay.keys(), ...unlisted.keys()];

// Days whose row this process created: every send for them was its own, so what
// it does not remember never happened.
const createdHere = new Set<string>();
export const noteCreated = (date: string): void => { createdHere.add(date); };

// For a row read with no poll id; undefined when no poll has gone out.
// `pendingBefore`: pending before the row was read, so an id saved since is not in it.
export function unsavedPoll(date: string, sessionId: string, pendingBefore: boolean): UnsavedPoll | undefined {
  if (underWay.has(date)) return "pending";
  const note = unlisted.get(date);
  if (note?.sessionId === sessionId) return note.confirmed ? "pending" : "unconfirmed";
  if (pendingBefore) return "pending";
  return createdHere.has(date) ? undefined : "forgotten";
}

// ── The id the database does not have yet ───────────────────────────────────

interface Posted {
  date: string;
  sessionId: string;
  messageId: number;
  wording: PollWording; // kept for later redraws
  replaces?: number; // the id the database had when this one was sent
  retries: number;
}

// Polls in the group whose id could not be saved, by session: the ticks save it.
const unsaved = new Map<string, Posted>();
export const savePending = (sessionId: string): boolean => unsaved.has(sessionId);
// After this many failed retries (about as many minutes) the organizers hear it.
const RETRIES_BEFORE_ALERT = 5;

// The day of a saved poll whose write answered no row: PostgREST filters the
// written row by `or=` again, and a write whose answer was lost matches nothing
// the next time. Undefined when there is nothing for the bot to tell: the row is
// not this poll's, or the SQL has queued a notice and the queue gives it.
async function dayAfterWrite(poll: Posted): Promise<string | undefined> {
  const db = createAdminClient();
  const saved = await db.from("training_sessions").select("status, poll_message_id").eq("id", poll.sessionId).maybeSingle();
  if (saved.error) throw saved.error;
  if (saved.data?.poll_message_id !== poll.messageId) return undefined;
  const queued = await db.from("bot_actions").select("id")
    .eq("status", "pending").in("action", ["cancel_session", "reactivate_session"]).eq("payload->>data", poll.date);
  if (queued.error) throw queued.error;
  return queued.data?.length ? undefined : saved.data.status as string;
}

// A retry writes only over an older id (Telegram counts them up): a slow one never
// takes the place of a newer poll's.
async function saveMessageId(poll: Posted, retry = false): Promise<boolean> {
  const started = performance.now();
  try {
    const update = createAdminClient()
      .from("training_sessions")
      .update({ poll_message_id: poll.messageId, poll_wording: poll.wording })
      .eq("id", poll.sessionId);
    // The status comes back with the write: a change made before it queued no
    // notice, one made after it does. No row back from a retry says nothing: the
    // day is read.
    const { data, error } = await (retry ? update.or(`poll_message_id.is.null,poll_message_id.lt.${poll.messageId}`) : update)
      .select("status, poll_message_id");
    if (error) throw error;
    const entry = unlisted.get(poll.date);
    if (entry?.sessionId === poll.sessionId) {
      const status = data?.[0]?.status ?? (retry ? await dayAfterWrite(poll) : undefined);
      if (status === undefined || (status === "cancelled") === entry.toldCancelled) unlisted.delete(poll.date);
      else entry.savedCancelled = status === "cancelled";
    }
    // Only now is the older poll a copy; until here a cancel still edits it.
    if (poll.replaces) pollReplaced(poll.replaces);
    botEvent("info", "poll_posted", { operation: "poll.publish", outcome: "confirmed" }, { sessionDate: poll.date });
    return true;
  } catch (error) {
    botFailure("poll.save_message_id", "supabase", started, error, "posted_metadata_unconfirmed", { sessionDate: poll.date });
    return false;
  }
}

export async function saveUnsavedPolls(): Promise<void> {
  for (const [sessionId, poll] of unsaved) {
    if (poll.date < todayInTz()) unsaved.delete(sessionId);
    // A send under way for that day writes its own id.
    else if (underWay.has(poll.date)) continue;
    else if (await saveMessageId(poll, true)) {
      if (unsaved.get(sessionId) === poll) unsaved.delete(sessionId);
    } else if (++poll.retries === RETRIES_BEFORE_ALERT) {
      void alertAdmins(`⚠️ Sondajul de ${dayLabel(poll.date)} e în grup, dar nu-l pot salva în bază. Până reușesc, o schimbare a zilei nu ajunge singură în el.`);
    }
  }
}

// ── One send per day at a time ──────────────────────────────────────────────

type Result = { ok: boolean; detail?: string };

// A slow answer from Telegram still brings the message id, so the send stays open
// this long. Whoever asks hears what became of it, not a guess made sooner.
const ANSWER_MS = 60_000;

// By day, the call that is posting its poll.
const underWay = new Map<string, Promise<Result>>();

interface PollRequest {
  date?: string;
  force?: boolean;
  // When the organizer asked: a poll that reached the group since is the one asked for.
  asked?: number;
  // A queued command read late: nothing goes out for a training already started.
  beforeStartOnly?: boolean;
}

// Posts tomorrow's attendance poll by default. A forced send intentionally
// publishes a new poll even if one is already in the group, but never beside one
// that is still on its way or reached the group after it was asked for.
export async function sendPoll(opts: PollRequest = {}): Promise<Result> {
  const date = opts.date ?? tomorrowInTz();
  const asked = opts.asked ?? Date.now();
  for (let other = underWay.get(date); other; other = underWay.get(date)) {
    // A call that sent nothing (a failed read, a refusal) leaves this one to go on.
    const first = await other.catch((): Result => ({ ok: false }));
    if (first.detail === "sent") return { ok: true, detail: "already-sent" };
    if (first.detail === UNCONFIRMED) return first;
  }
  const send = publishPoll(date, asked, opts).finally(() => underWay.delete(date));
  underWay.set(date, send);
  return send;
}

async function publishPoll(sessionDate: string, asked: number, opts: PollRequest): Promise<Result> {
  const context = { sessionDate };
  let started = performance.now();
  const groupChatId = process.env.TELEGRAM_GROUP_CHAT_ID;
  if (!groupChatId) {
    botFailure("poll.read_group_config", "bot", started, null, "failed", context);
    return { ok: false, detail: "config" };
  }

  const supabase = createAdminClient();
  const cfg = await getBotConfig();
  // The read has logged its own failure.
  if (!cfg) return { ok: false, detail: "setările botului n-au putut fi citite" };
  started = performance.now();
  let { data: existing, error: selErr } = await supabase
    .from("training_sessions")
    .select("id, poll_message_id, status, starts_at, location")
    .eq("session_date", sessionDate)
    .maybeSingle();
  if (selErr) {
    botFailure("poll.read_session", "supabase", started, selErr, "failed", context);
    return { ok: false, detail: "select" };
  }

  let sessionId = existing?.id as string | undefined;
  const startsAt = hhmm(String(existing?.starts_at ?? cfg.trainingTime));
  if (opts.beforeStartOnly && sessionDate === todayInTz() && (localMinuteInstant(sessionDate, startsAt) ?? Infinity) <= Date.now()) {
    return { ok: false, detail: "antrenamentul de azi a început; sondajul n-a plecat" };
  }
  if (!sessionId) {
    started = performance.now();
    const { data: inserted, error: insErr } = await supabase
      .from("training_sessions")
      .insert({
        session_date: sessionDate,
        starts_at: cfg.trainingTime,
        location: cfg.location,
        status: "scheduled",
      })
      .select("id")
      .single();
    if (insErr?.code === '23505') {
      started = performance.now();
      const winner = await supabase.from('training_sessions').select('id, poll_message_id, status, starts_at, location').eq('session_date', sessionDate).single();
      if (winner.error || !winner.data) {
        botFailure("poll.read_session", "supabase", started, winner.error, "failed", context);
        return { ok: false, detail: "select" };
      }
      existing = winner.data;
      sessionId = existing.id;
    } else if (insErr || !inserted) {
      botFailure("poll.create_session", "supabase", started, insErr, "failed", context);
      return { ok: false, detail: "insert" };
    }
    else {
      sessionId = inserted.id as string;
      noteCreated(sessionDate);
    }
  }

  if (!sessionId) return { ok: false, detail: 'select' };
  if (existing?.status === "cancelled") {
    botEvent("info", "poll_skipped", { operation: "poll.publish", outcome: "cancelled" }, context);
    return { ok: true, detail: "cancelled" };
  }
  const last = pollDeliveries.get(sessionDate);
  if (last?.sessionId === sessionId && last.at > asked) {
    return last.confirmed ? { ok: true, detail: "already-sent" } : { ok: false, detail: UNCONFIRMED };
  }
  // In the group, only the database has not heard: no second one while the bot tries.
  if ((unsaved.get(sessionId)?.retries ?? RETRIES_BEFORE_ALERT) < RETRIES_BEFORE_ALERT) {
    return { ok: true, detail: "already-sent" };
  }
  if (!opts.force) {
    if (existing?.poll_message_id || wasPollAccepted(sessionDate, sessionId)) {
      return { ok: true, detail: "already-sent" };
    }
    if (pollDeliveries.get(sessionDate)?.sessionId === sessionId) {
      botEvent("warn", "poll_skipped", { operation: "poll.publish", outcome: "unconfirmed" }, context);
      return { ok: false, detail: UNCONFIRMED };
    }
  }
  const configured = effectiveWording({
    title: cfg.pollTitle,
    yes: cfg.pollYesLabel,
    no: cfg.pollNoLabel,
  });
  const wording = {
    ...configured,
    title: pollTitleFor(sessionDate, todayInTz(), configured.title),
  };
  const keyboard = pollKeyboard(sessionId, wording);
  const time = existing?.starts_at ? hhmm(String(existing.starts_at)) : cfg.trainingTime;
  const location = existing?.location ?? cfg.location;

  // Initial message with a friendly call-to-action; edited live as people vote.
  const text = buildPollText(pollHeader(sessionDate, time, location, wording.title), [], []);

  started = performance.now();
  const sent = await observeTelegram("poll.send_message", () => sendMessage(groupChatId, text, {
    parse_mode: "HTML",
    reply_markup: { inline_keyboard: withTrainingLink(keyboard) },
  }, AbortSignal.timeout(ANSWER_MS)), "unconfirmed", undefined, context).catch(() => null);

  // A refusal is final; after a 5xx the poll may be in the group.
  if (sent && !sent.ok && (sent.error_code ?? 500) < 500) return { ok: false, detail: "telegram" };
  if (!sent?.result) {
    if (sent?.ok) botFailure("poll.send_message", "telegram", started, null, "unconfirmed", context);
    rememberDelivery(sessionDate, sessionId, false);
    if (!existing?.poll_message_id) noteUnlisted(sessionDate, sessionId, false);
    return { ok: false, detail: UNCONFIRMED };
  }

  rememberDelivery(sessionDate, sessionId, true);
  if (!existing?.poll_message_id) noteUnlisted(sessionDate, sessionId, true);
  const messageId = sent.result.message_id;
  pollPosted(messageId, shownDay({ status: "scheduled", starts_at: time, location }));
  const posted: Posted = { date: sessionDate, sessionId, messageId, wording, replaces: existing?.poll_message_id ?? undefined, retries: 0 };
  if (await saveMessageId(posted)) unsaved.delete(sessionId);
  else unsaved.set(sessionId, posted);
  return { ok: true, detail: "sent" };
}
