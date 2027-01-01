// The one place that knows what the bot last read about the settings and about
// today's training, and when each read began: what was read, which minutes were
// missed, and whether an outage is running. The scheduled jobs ask it.
import type { BotConfig } from "./config.js";
import { botFailure } from "./log.js";
import { createAdminClient } from "./supabase.js";
import { todayInTz } from "./tz.js";

// ── The settings ─────────────────────────────────────────────────────────────

// The settings of the latest read that worked since the bot started. Latest by
// when it began, so an older read that answers late does not bring back what was
// changed meanwhile.
let settings: { order: number; config: BotConfig } | null = null;
let settingsReads = 0;
let settingsAlerted = false;

// null: no read has worked yet, so the fixed-time jobs and the poll send
// nothing rather than go by DEFAULT_CONFIG.
export function lastReadConfig(): BotConfig | null {
  return settings?.config ?? null;
}

// Called as a read of the settings begins; what it returns keeps what was read.
export function settingsReading(): (config: BotConfig) => void {
  const order = ++settingsReads;
  return (config) => {
    if (!settings || order > settings.order) settings = { order, config };
  };
}

// With nothing read since the start the organizers hear it once. Returns how to
// take the claim back when the alert did not go out, or null when none is due.
export function claimSettingsAlert(): (() => void) | null {
  if (settings || settingsAlerted) return null;
  settingsAlerted = true;
  return () => { settingsAlerted = false; };
}

// ── Today's training ─────────────────────────────────────────────────────────

export interface TodaySession {
  id: string;
  startsAt: string;
  status: string;
}

// What was last read for a day. By when the read began, so an older one that
// answers late does not bring back what was changed meanwhile.
let lastDay: { order: number; day: string; session: TodaySession | null } | null = null;
let dayReads = 0;

// undefined: nothing was read for that day.
export function knownSession(day: string): TodaySession | null | undefined {
  return lastDay?.day === day ? lastDay.session : undefined;
}

export async function readDay(day: string) {
  const order = ++dayReads;
  const { data, error } = await createAdminClient()
    .from("training_sessions")
    .select("id, starts_at, status")
    .eq("session_date", day)
    .maybeSingle();
  if (error) return { order, error, session: null };
  const session: TodaySession | null = data
    ? { id: data.id as string, startsAt: String(data.starts_at), status: String(data.status) }
    : null;
  if (!lastDay || order > lastDay.order) lastDay = { order, day, session };
  return { order, error: null, session };
}

// ── The outage ───────────────────────────────────────────────────────────────

// The tick's reads of today that are failing now, one after another: when the first
// and the last of them began, and the number of the last. Reads that hang answer
// out of order, so none of the three ever moves towards the other end.
let failing: { since: number; last: number; order: number } | null = null;
// A pause in the tick's reads (scheduler switched off) ends the run.
const SAME_RUN_MS = 3 * 60_000;
let lastBegunAt = 0;
const failingMinutes = () => failing ? Math.floor(failing.last / 60_000) - Math.floor(failing.since / 60_000) : 0;

// The day the organizers heard that its training can't be read.
let outageAlertedOn: string | null = null;
// Whether they heard about the reads failing now: one outage over midnight is one alert.
let outageAlerted = false;
// How long the reads fail before they hear it: a lost request or a short break
// passes by itself, and five minutes is still early for a reminder that goes two
// hours before the training.
const OUTAGE_MINUTES = 5;

// Today's training, for the scheduler's reminder and summary checks (KTD12).
// A failed read is not "no training": `session` is what was last read for that
// day, or undefined when nothing was. `unreadMinutes` says for how long the reads
// have been failing.
export async function todaysSession(
  day: string = todayInTz(),
): Promise<{ session: TodaySession | null | undefined; unread: boolean; unreadMinutes: number }> {
  const started = performance.now();
  // Timed by when each read begins: not by when it answers, nor by the minute of
  // a tick that waited before it.
  const at = Date.now();
  if (at - lastBegunAt > SAME_RUN_MS) failing = null;
  lastBegunAt = at;
  const read = await readDay(day);
  if (!read.error) {
    // An older read that answers late says nothing about the ones that failed after it.
    if (failing && read.order > failing.order) failing = null;
    return { session: read.session, unread: false, unreadMinutes: failingMinutes() };
  }
  botFailure("schedule.today_session", "supabase", started, read.error, "failed", { sessionDate: day });
  // A read that began before one that worked does not start a run.
  if (!lastDay || read.order > lastDay.order) {
    failing = {
      since: Math.min(failing?.since ?? at, at),
      last: Math.max(failing?.last ?? at, at),
      order: Math.max(failing?.order ?? 0, read.order),
    };
  }
  return { session: knownSession(day), unread: true, unreadMinutes: failingMinutes() };
}

// True once the reads have failed long enough: once per outage, at most once a
// day. Returns how to take the claim back when the alert did not go out.
export function claimOutageAlert(day: string, unreadMinutes: number, wanted: boolean): (() => void) | null {
  if (!unreadMinutes) outageAlerted = false;
  if (unreadMinutes < OUTAGE_MINUTES || outageAlerted || !wanted || outageAlertedOn === day) return null;
  outageAlertedOn = day;
  outageAlerted = true;
  return () => { outageAlertedOn = null; outageAlerted = false; };
}

// ── Missed minutes ───────────────────────────────────────────────────────────

// For one job: the minutes of a day at which the tick could not read the training
// and knew of nothing to run. The next good read tells whether the job was due at
// one of them, and that minute is answered once.
export function missedMinutes() {
  let unseen = { day: "", minutes: new Set<string>() };
  return (day: string, hhmm: string, unread: boolean, due: (minute: string) => boolean): string | null => {
    if (day < unseen.day) return null; // a late tick of the day before
    if (day > unseen.day) unseen = { day, minutes: new Set() };
    if (unread) {
      if (!due(hhmm)) unseen.minutes.add(hhmm);
      return null;
    }
    const missed = [...unseen.minutes].find((minute) => minute !== hhmm && due(minute));
    // Answered for all of them: a training moved later on is not this read's fault.
    unseen.minutes.clear();
    return missed ?? null;
  };
}
