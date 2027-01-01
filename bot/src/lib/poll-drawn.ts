// What each group poll shows, as far as this process knows, by message: only an
// edit Telegram accepted counts. One that was refused or got no answer is left to
// a later tick (jobs/stale-polls.ts), and so is a redraw whose reads failed.
import type { TelegramResponse } from "./telegram.js";

// A refusal Telegram would repeat (message deleted, bot removed) slows down
// after this many. A rate limit, a timeout or a 5xx is tried until it works.
const MAX_REFUSALS = 3;
// From then on it is tried every half hour: a bot put back in the group corrects
// the poll the same day, and a deleted message costs 48 requests a day.
const REFUSED_PAUSE_MS = 30 * 60_000;

interface PollState {
  cancelled?: boolean; // ANULAT or open, as last accepted
  accepted?: number; // the newest edit Telegram accepted, by its number
  failed: number; // the latest edit that failed, by its number; 0 = none pending
  notBefore: number; // Telegram's retry_after, or the pause after repeated refusals
  refusals: number;
}

const polls = new Map<number, PollState>();
const stateOf = (messageId: number): PollState => polls.get(messageId) ?? { failed: 0, notBefore: 0, refusals: 0 };
let edits = 0;

// Taken before an edit's first read, the training's included: an edit with a higher
// number read everything after it, so an older one accepted later is redrawn.
export const nextPollEdit = (): number => ++edits;

export function pollAccepted(messageId: number, edit: number, cancelled: boolean): void {
  const { failed, accepted = 0, notBefore } = stateOf(messageId);
  // Older votes landed on top of newer ones: the poll is owed a redraw.
  const pending = edit < accepted ? Math.max(failed, accepted) : failed > edit ? failed : 0;
  polls.set(messageId, { cancelled, accepted: Math.max(edit, accepted), failed: pending, notBefore: pending ? notBefore : 0, refusals: 0 });
}

// `reply` is Telegram's refusal; none when no answer came, or when the poll could
// not even be rendered.
export function pollNotAccepted(messageId: number, edit = nextPollEdit(), reply?: TelegramResponse): void {
  const state = stateOf(messageId);
  const code = reply?.error_code ?? 0;
  const refused = code >= 400 && code < 500 && code !== 429;
  const refusals = state.refusals + (refused ? 1 : 0);
  const wait = refused && refusals >= MAX_REFUSALS ? REFUSED_PAUSE_MS : (reply?.parameters?.retry_after ?? 0) * 1000;
  polls.set(messageId, {
    ...state,
    failed: Math.max(state.failed, edit),
    notBefore: Math.max(state.notBefore, Date.now() + wait),
    refusals,
  });
}

// A redraw that did not get its reads may not even know the message: by day.
const owed = new Map<string, number>();
export const oweRedraw = (date: string, edit = nextPollEdit()): void => {
  owed.set(date, Math.max(owed.get(date) ?? 0, edit));
};
// Reads that began before the ones that failed settle nothing.
export const redrawRead = (date: string, edit: number): void => {
  if ((owed.get(date) ?? 0) <= edit) owed.delete(date);
};
export const redrawOwed = (date: string): boolean => owed.has(date);

// Whether a tick redraws this poll. `stale`: its tally changed, or a redraw is owed.
export function pollDue(messageId: number, cancelled: boolean, stale: boolean): boolean {
  const state = polls.get(messageId);
  if (!state) return stale;
  if (Date.now() < state.notBefore) return false;
  return stale || state.failed > 0 || (state.cancelled !== undefined && state.cancelled !== cancelled);
}
