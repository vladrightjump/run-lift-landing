import { rpcStrict } from '../../../shared/lib/rpc';

/** Răspunsul la linkul personal din bot (`runlift.member_entry`). */
export type EntryReply = { status: 'confirm'; name: string } | { status: 'open'; token: string; user_id: string }
  | { status: 'expired'; bot_username: string | null } | { status: 'not_member' };

/**
 * Codul din `/cont#intra=…`. Îl scoate din adresă la prima citire, ca să nu rămână în istoric
 * sau într-un link copiat; de aici înainte există doar în memoria paginii.
 */
export function takeEntryCode() {
  const { hash, pathname, search } = window.location;
  if (!hash.startsWith('#intra=')) return undefined;
  window.history.replaceState(window.history.state, '', pathname + search);
  return hash.slice('#intra='.length);
}

/** Fără `confirm` doar spune al cui e contul; linkul rămâne valabil. */
export async function openEntry(code: string, confirm: boolean, signal?: AbortSignal) {
  const reply = await rpcStrict<EntryReply | null>('member_entry', { p_code: code, p_confirm: confirm }, signal);
  if (!reply || !['confirm', 'open', 'expired', 'not_member'].includes(reply.status)) throw new Error('invalid_result');
  return reply;
}

/** Linkul spre botul grupului, sau nimic dacă serverul nu știe un nume valid. */
export function botLink(username: string | null | undefined, start: string) {
  const bot = username?.replace(/^@/, '') ?? '';
  return /^[A-Za-z][A-Za-z0-9_]{4,31}$/.test(bot) ? `https://t.me/${bot}?start=${start}` : undefined;
}
