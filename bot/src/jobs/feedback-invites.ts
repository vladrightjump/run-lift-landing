import { withinDeadline } from '../lib/deadline.js';
import { FEEDBACK_INVITE_TEXT, memberFormLinks, type MemberFormLinks } from '../lib/feedback-invitation.js';
import { botFailure } from '../lib/log.js';
import { currentTelegramMember } from '../lib/membership.js';
import { createAdminClient } from '../lib/supabase.js';
import { getMe, getTelegramGroupChat, sendMessage } from '../lib/telegram.js';

const INVITES_PER_TICK = 5;

type FeedbackInvite = { id: string; member_id: string | null; telegram_user_id: number | null; message?: string };
type Unavailable = 'group_unavailable' | 'member_unavailable' | 'feedback_link_unavailable';
type Outcome = { status: 'sent'; result: 'telegram_accepted' }
  | { status: 'failed'; result: Unavailable | 'telegram_rejected' }
  | { status: 'unconfirmed'; result: 'delivery_unconfirmed' };

async function inviteRpc<T>(fn: string, params: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await withinDeadline(7_000, signal =>
    createAdminClient().rpc(fn, params).abortSignal(signal));
  if (error) throw error;
  return data as T;
}

function isMissingQueue(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error &&
    ['PGRST202', '42883', '42P01'].includes(String(error.code));
}

async function claimFeedbackInvite() {
  try {
    return await inviteRpc<FeedbackInvite | null>('claim_telegram_feedback_invite', { p_include_custom: true });
  } catch (error) {
    if (!isMissingQueue(error)) throw error;
    // Until the SQL migration is present, the earlier queue only contains standard invitations.
    return inviteRpc<FeedbackInvite | null>('claim_telegram_feedback_invite');
  }
}

async function sendInvite(chatId: string | number, text: string, links: MemberFormLinks): Promise<Outcome> {
  const started = performance.now();
  try {
    const response = await sendMessage(chatId, text, {
      reply_markup: { inline_keyboard: links }, link_preview_options: { is_disabled: true },
    });
    const messageId = response.result?.message_id;
    if (response.ok && typeof messageId === 'number' && Number.isSafeInteger(messageId) && messageId > 0) {
      return { status: 'sent', result: 'telegram_accepted' };
    }
    if (!response.ok && response.error_code !== undefined && response.error_code < 500) {
      botFailure('feedback_invite.send', 'telegram', started, response);
      return { status: 'failed', result: 'telegram_rejected' };
    }
    botFailure('feedback_invite.send', 'telegram', started, response, 'unconfirmed');
  } catch (error) {
    botFailure('feedback_invite.send', 'telegram', started, error, 'unconfirmed');
  }
  return { status: 'unconfirmed', result: 'delivery_unconfirmed' };
}

async function deliverInvite(group: string | undefined, invite: FeedbackInvite): Promise<Outcome> {
  const started = performance.now();
  let unavailable: Unavailable = 'group_unavailable';
  try {
    if (!group) return { status: 'failed', result: unavailable };
    const chat = await getTelegramGroupChat(group);
    if (!chat || !Number.isSafeInteger(chat.id) || chat.id >= 0 || String(chat.id) !== group) {
      return { status: 'failed', result: unavailable };
    }

    unavailable = 'feedback_link_unavailable';
    const links = memberFormLinks(await getMe());
    if (!links) return { status: 'failed', result: unavailable };

    const userId = invite.telegram_user_id;
    if (invite.member_id === null && userId === null) {
      return sendInvite(group, FEEDBACK_INVITE_TEXT.group, links);
    }

    unavailable = 'member_unavailable';
    if (invite.member_id === null || userId === null || !Number.isSafeInteger(userId) || userId < 1 ||
        !(await currentTelegramMember(group, userId))) {
      return { status: 'failed', result: unavailable };
    }
    return sendInvite(userId, invite.message ?? FEEDBACK_INVITE_TEXT.private, links);
  } catch (error) {
    botFailure('feedback_invite.prepare', 'telegram', started, error);
    return { status: 'failed', result: unavailable };
  }
}

export function createFeedbackInviteWorker() {
  let running = false;

  return async (group: string | undefined): Promise<void> => {
    if (running) return;
    running = true;
    try {
      for (let i = 0; i < INVITES_PER_TICK; i++) {
        let invite: FeedbackInvite | null;
        const started = performance.now();
        try {
          invite = await claimFeedbackInvite();
        } catch (error) {
          if (!isMissingQueue(error)) botFailure('feedback_invite.claim', 'supabase', started, error, 'retry');
          return;
        }
        if (!invite) return;

        // The committed claim keeps this send from repeating, even if recording the outcome fails.
        const { status, result } = await deliverInvite(group, invite);
        const finishingAt = performance.now();
        try {
          await inviteRpc('finish_telegram_feedback_invite', { p_id: invite.id, p_status: status, p_result: result });
        } catch (error) {
          botFailure('feedback_invite.finish', 'supabase', finishingAt, error, 'unconfirmed');
          return;
        }
      }
    } finally {
      running = false;
    }
  };
}
