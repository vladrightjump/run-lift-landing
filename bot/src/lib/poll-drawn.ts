// What each group poll shows, as far as this process knows, by message: only an
// edit Telegram accepted counts. One that was refused or got no answer is left to
// a later tick (jobs/stale-polls.ts).
import type { TelegramResponse } from "./telegram.js";

// A refusal Telegram would repeat (message deleted, bot removed) is given up
// after this many. A rate limit, a timeout or a 5xx is tried until it works.
const MAX_REFUSALS = 3;

interface PollState {
  cancelled?: boolean; // ANULAT or open, as last accepted
  failed: number; // the latest edit that failed, by its number; 0 = none pending
  notBefore: number; // Telegram's retry_after
  refusals: number;
}

const polls = new Map<number, PollState>();
const stateOf = (messageId: number): PollState => polls.get(messageId) ?? { failed: 0, notBefore: 0, refusals: 0 };
let edits = 0;

// The number of an edit about to start: a later one has read a newer day, so an
// older one that is accepted late does not settle what a later one failed.
export const nextPollEdit = (): number => ++edits;

export function pollAccepted(messageId: number, edit: number, cancelled: boolean): void {
  const { failed } = stateOf(messageId);
  polls.set(messageId, { cancelled, failed: failed > edit ? failed : 0, notBefore: 0, refusals: 0 });
}

// `reply` is Telegram's refusal; none when no answer came, or when the poll could
// not even be rendered.
export function pollNotAccepted(messageId: number, edit = nextPollEdit(), reply?: TelegramResponse): void {
  const state = stateOf(messageId);
  const code = reply?.error_code ?? 0;
  polls.set(messageId, {
    ...state,
    failed: edit,
    notBefore: Math.max(state.notBefore, Date.now() + (reply?.parameters?.retry_after ?? 0) * 1000),
    refusals: state.refusals + (code >= 400 && code < 500 && code !== 429 ? 1 : 0),
  });
}

// Whether a tick redraws this poll. `stale`: the database says its tally changed.
export function pollDue(messageId: number, cancelled: boolean, stale: boolean): boolean {
  const state = polls.get(messageId);
  if (!state) return stale;
  if (state.refusals >= MAX_REFUSALS || Date.now() < state.notBefore) return false;
  return stale || state.failed > 0 || (state.cancelled !== undefined && state.cancelled !== cancelled);
}
