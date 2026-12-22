import { memberFormDeepLink } from './feedback-invitation.js';
import { createAdminClient } from './supabase.js';
import { getChatMember, getMe, sendMessage, type TelegramMember } from './telegram.js';

export type MembershipState = 'in_group' | 'left' | 'kicked';
export function membershipState(member: TelegramMember): MembershipState {
  if (member.status === 'kicked') return 'kicked';
  if (member.status === 'left' || (member.status === 'restricted' && !member.is_member)) return 'left';
  return 'in_group';
}

export async function currentTelegramMember(group: string, id: number): Promise<TelegramMember | null> {
  const result = await getChatMember(group, id);
  if (!result.ok || !result.result || result.result.user.id !== id) throw new Error('Membership unavailable');
  return !result.result.user.is_bot && membershipState(result.result) === 'in_group' ? result.result : null;
}

export async function recordMembership(chatId: string | number, member: TelegramMember, observedAt: string): Promise<void> {
  if (String(chatId) !== process.env.TELEGRAM_GROUP_CHAT_ID || member.user.is_bot) return;
  const { error } = await createAdminClient().rpc('record_telegram_membership', {
    p_user_id: member.user.id, p_chat_id: String(chatId), p_state: membershipState(member),
    p_observed_at: observedAt, p_username: member.user.username ?? null,
    p_first_name: member.user.first_name ?? null, p_last_name: member.user.last_name ?? null,
  });
  if (error) throw error;
  {
    // Conversion and closure follow the verified observation, never an invitation alone.
    const result = await createAdminClient().rpc('trial_convert', { p_telegram_id: member.user.id });
    if (result.error && !['PGRST202', '42883', '42P01'].includes(result.error.code)) throw result.error;
  }
}

/** An exact, case-insensitive username filter: in ILIKE, the underscore matches any character. */
export const exactUsername = (username: string) => username.replace(/[\\%_]/g, '\\$&');

/**
 * A member record for someone verified in the group. An existing record stays as it is; one that
 * organizers saved with only the username gets the Telegram ID, as at the first vote.
 */
export async function ensureMember(user: TelegramMember['user'], privateMessages: boolean): Promise<void> {
  const db = createAdminClient();
  const known = await db.from('members').select('id').eq('telegram_user_id', user.id).maybeSingle();
  if (known.error) throw known.error;
  if (known.data) return;
  if (user.username) {
    const saved = await db.from('members').select('id').is('telegram_user_id', null)
      .ilike('telegram_username', exactUsername(user.username)).maybeSingle();
    if (saved.error) throw saved.error;
    if (saved.data) {
      const linked = await db.from('members').update({ telegram_user_id: user.id }).eq('id', saved.data.id);
      if (linked.error) throw linked.error;
      return;
    }
  }
  const { error } = await db.from('members').upsert({
    telegram_user_id: user.id, telegram_username: user.username ?? null,
    full_name: [user.first_name, user.last_name].filter(Boolean).join(' ').slice(0, 80) || 'Membru ' + user.id,
    status: 'active', bot_dm_enabled: privateMessages,
  }, { onConflict: 'telegram_user_id', ignoreDuplicates: true });
  if (error) throw error;
}

export async function recordMembershipUpdate(
  chatId: number, member: TelegramMember, timestamp: number, joined: boolean,
): Promise<void> {
  if (String(chatId) !== process.env.TELEGRAM_GROUP_CHAT_ID || member.user.is_bot) return;
  await recordMembership(chatId, member, new Date(timestamp * 1000).toISOString());
  if (!joined) return;

  const link = memberFormDeepLink(await getMe(), 'profil');
  if (!link) throw new Error('Profile welcome link unavailable');
  const { data: claimed, error } = await createAdminClient().rpc('claim_telegram_profile_welcome', {
    p_user_id: member.user.id, p_chat_id: String(chatId),
  });
  if (error && ['PGRST202', '42883'].includes(error.code)) return;
  if (error) throw error;
  if (!claimed) return;

  // A timed-out Telegram send may still succeed. Never resend a claimed welcome.
  const sent = await sendMessage(chatId,
    'Bine ai venit la Runlift! Poți completa profilul tău de antrenament în conversația privată cu botul.',
    { reply_markup: { inline_keyboard: [[{ text: 'Completează profilul', url: link }]] } },
  ).catch(() => null);
  if (sent?.error_code === 429) {
    const retry = await createAdminClient().rpc('release_telegram_profile_welcome', { p_user_id: member.user.id });
    if (retry.error) throw retry.error;
    throw new Error('Profile welcome rate limited');
  }
  if (!sent?.ok) console.error('[membership] welcome delivery not confirmed');
}

// One bounded batch per tick, including existing members who never rejoin.
// Errors never mean "left". Keep the last observation and retry later.
let running = false;
export async function syncMemberships(): Promise<void> {
  const group = process.env.TELEGRAM_GROUP_CHAT_ID;
  if (!group || running) return;
  running = true;
  try {
    const db = createAdminClient();
    const { data, error } = await db.rpc('telegram_membership_candidates', { p_chat_id: group });
    if (error) throw error;
    for (const row of data ?? []) {
      const started = new Date().toISOString();
      try {
        const result = await getChatMember(group, Number(row.telegram_user_id));
        if (!result.ok || !result.result) throw new Error(result.description ?? 'Telegram indisponibil');
        await recordMembership(group, result.result, started);
      } catch {
        const { error: retryError } = await db.rpc('telegram_membership_retry', { p_user_id: row.telegram_user_id, p_chat_id: group });
        if (retryError) throw retryError;
      }
    }
  } finally { running = false; }
}
