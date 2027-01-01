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

// One alert per poll when no update arrives within 3 hours of it. A failed read
// throws to the caller and leaves the poll unalerted, as does an alert that
// reached nobody. lastUpdateAt is asked again
// after the read, so an update that arrives meanwhile counts.
export function createSilenceCheck(deps: {
  startedAt: number;
  lastUpdateAt: () => number | null;
  readSessions: (dates: string[], signal: AbortSignal) => Promise<{ session_date: string; poll_message_id: number | null }[]>;
  alert: (text: string) => Promise<boolean>;
}) {
  let alertedPoll: number | null = null;
  return async (now: number, pollDays: number[], pollTime: string): Promise<void> => {
    const slots = pollSlots(now, pollDays, pollTime);
    if (!slots.length) return;
    // An update after the newest poll already rules the alert out: skip the read.
    const beforeRead = deps.lastUpdateAt();
    if (beforeRead !== null && beforeRead >= slots[0].sentAt) return;
    const rows = await deps.readSessions(slots.map((slot) => slot.sessionDate), AbortSignal.timeout(10_000));
    const pollSentAt = lastPollSentAt(slots, rows);
    const { startedAt } = deps;
    if (!silenceAlertDue({ now, startedAt, lastUpdateAt: deps.lastUpdateAt(), pollSentAt, alertedPoll })) return;
    // Marked before the send, so a check that runs meanwhile stays quiet.
    alertedPoll = pollSentAt;
    const given = await deps.alert("⚠️ Botul n-a primit niciun mesaj de la Telegram în 3 ore de la sondaj. Verifică grupul și webhook-ul.");
    if (!given) alertedPoll = null;
  };
}
