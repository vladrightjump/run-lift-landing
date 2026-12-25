import { localMinuteInstant, shiftLocalDate, ymdInTz } from "./tz.js";

// A sent poll normally brings dozens of updates within 3 hours (11:40 poll,
// December history), so a longer silence points at a delivery problem.
const SILENCE_MS = 3 * 60 * 60_000;

interface PollSlot { sessionDate: string; sentAt: number }

// Today's and yesterday's scheduled polls already due, newest first. A poll
// targets the next day's training.
export function pollSlots(now: number, pollDays: number[], pollTime: string): PollSlot[] {
  const today = ymdInTz(new Date(now));
  return [today, shiftLocalDate(today, -1)].flatMap((day): PollSlot[] => {
    if (!pollDays.includes(new Date(`${day}T00:00:00Z`).getUTCDay())) return [];
    const sentAt = localMinuteInstant(day, pollTime);
    return sentAt !== null && sentAt <= now ? [{ sessionDate: shiftLocalDate(day, 1), sentAt }] : [];
  });
}

// The send time of the newest poll that reached the group, from the stored
// poll_message_id, so it survives a restart.
export function lastPollSentAt(slots: PollSlot[], rows: { session_date: string; poll_message_id: number | null }[]): number | null {
  const slot = slots.find((s) => rows.some((row) => row.session_date === s.sessionDate && row.poll_message_id !== null));
  return slot?.sentAt ?? null;
}

// lastUpdateAt is null until an update arrives in this process; the silence
// then counts from the process start, as long as it began within the window.
export function silenceAlertDue(s: {
  now: number;
  startedAt: number;
  lastUpdateAt: number | null;
  pollSentAt: number | null;
  alertedPoll: number | null;
}): boolean {
  if (s.pollSentAt === null || s.pollSentAt === s.alertedPoll) return false;
  if (s.lastUpdateAt !== null && s.lastUpdateAt >= s.pollSentAt) return false;
  if (s.startedAt >= s.pollSentAt + SILENCE_MS) return false;
  return s.now - Math.max(s.pollSentAt, s.startedAt) >= SILENCE_MS;
}
