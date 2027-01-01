import { hhmm as hhmmOf, trainingDays } from "./sessions.js";
import { shiftLocalDate } from "./tz.js";

// Pure scheduling predicate, kept separate so it can be unit-tested without a
// timer or DB. Returns true when a job configured for `days` at `time` is due
// at the given local `weekday`/`hhmm`.
//   days    — allowed weekdays, 0=Sun … 6=Sat
//   time    — "HH:MM"
//   weekday — current local weekday (0=Sun … 6=Sat)
//   hhmm    — current local time "HH:MM"
// "HH:MM" minus N minutes, wrapping over midnight.
function minusMinutes(hhmm: string, mins: number): string {
  const [h, m] = hhmm.split(":").map(Number);
  let t = h * 60 + m - mins;
  while (t < 0) t += 1440;
  return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
}

export function isDue(
  days: number[],
  time: string,
  weekday: number,
  hhmm: string,
): boolean {
  return Array.isArray(days) && days.includes(weekday) && hhmm === time;
}

// A started tick can reach its decision hours later, behind a request that
// hangs. A fixed-time job that late is dropped, and so is one about a training
// that started while the tick was waiting; one already under way when the tick
// began stops nothing. Returns why, or null while the job may still go.
const LATEST_DECISION_MS = 10 * 60_000;
export function tooLate(
  tickAt: number,
  now: number,
  trainingStartsAt: number | null = null,
): "late" | "training_started" | null {
  if (trainingStartsAt !== null && trainingStartsAt > tickAt && trainingStartsAt <= now) return "training_started";
  return now - tickAt > LATEST_DECISION_MS ? "late" : null;
}

// A local minute can occur twice when clocks go back. Continue the minute
// ticks, but run each time-based action only once for that local date and time.
// The day before the newest one stays open: a slow tick from 23:59 may claim
// after the 00:00 tick has.
export function localScheduleClaims() {
  let oldest = "";
  const claims = new Set<string>();
  return (date: string, hhmm: string, action: string): boolean => {
    const dayBefore = shiftLocalDate(date, -1);
    if (dayBefore > oldest) {
      oldest = dayBefore;
      for (const old of claims) if (old < oldest) claims.delete(old);
    }
    const key = `${date} ${hhmm} ${action}`;
    if (date < oldest || claims.has(key)) return false;
    claims.add(key);
    return true;
  };
}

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

// The two 10-minute checks run once in each 10 minutes of the clock, on the
// first tick of that slot to reach them, by the time the tick started: a slow or
// overlapping tick neither skips nor doubles them. The slot the process started
// in is left out, so a restart waits for the next round minute.
const TEN_MINUTES_MS = 10 * 60_000;
export function tenMinuteClaims(startedAt: number) {
  let claimed = Math.floor(startedAt / TEN_MINUTES_MS);
  return (tickAt: number): boolean => {
    const slot = Math.floor(tickAt / TEN_MINUTES_MS);
    if (slot <= claimed) return false;
    claimed = slot;
    return true;
  };
}

// ── The day's training drives the automations (KTD12 in the training-day plan)

// The auto-reminder goes two hours before today's training — its own time, so
// a moved or extra training pulls it along (R22) — and at most once per
// training while the process runs: a move after the reminder doesn't repeat it.
export function reminderDue(
  today: { id: string; startsAt: string; status: string } | null,
  hhmm: string,
  reminded: ReadonlySet<string>,
): boolean {
  if (!today || today.status !== "scheduled" || reminded.has(today.id)) return false;
  return hhmm === minusMinutes(hhmmOf(today.startsAt), 120);
}

// The morning summary goes on its configured days and, at its usual time, on a
// day with a training outside the schedule (an extra; R23). With no summary
// days configured, summaries are off — extras included.
export function summaryDue(
  cfg: { summaryDays: number[]; summaryTime: string; pollDays: number[] },
  weekday: number,
  hhmm: string,
  today: { status: string } | null,
): boolean {
  if (isDue(cfg.summaryDays, cfg.summaryTime, weekday, hhmm)) return true;
  if (cfg.summaryDays.length === 0 || hhmm !== cfg.summaryTime) return false;
  const scheduleDay = trainingDays(cfg.pollDays).includes(weekday);
  return today?.status === "scheduled" && !scheduleDay;
}

// BOT_SCHEDULER=off starts only the webhook: no ticks, no queue (KTD15). For a
// local rehearsal against the real database; never set on Railway.
export function schedulerEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return env.BOT_SCHEDULER !== "off";
}

// The inactivity check runs once a day, on the first tick from 09:00 on
// (KTD5): a restart later in the morning still runs it, a second tick the same
// day does not. Duplicate cycles are prevented in the database anyway.
const INACTIVITY_TIME = "09:00";
export function inactivityDue(hhmm: string, today: string, lastRun: string | null): boolean {
  return hhmm >= INACTIVITY_TIME && lastRun !== today;
}
