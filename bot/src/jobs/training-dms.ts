import { withinDeadline } from '../lib/deadline.js';
import { memberFormDeepLink } from '../lib/feedback-invitation.js';
import { botFailure } from '../lib/log.js';
import { currentTelegramMember } from '../lib/membership.js';
import { dayLabel } from '../lib/poll-text.js';
import { createAdminClient } from '../lib/supabase.js';
import { getMe, sendMessage, type InlineKeyboard } from '../lib/telegram.js';

let startUrl: string | undefined;
export async function prepareTrainingLink() {
  if (startUrl) return;
  const started = performance.now();
  try {
    startUrl = memberFormDeepLink(await getMe(), 'training');
  } catch (error) {
    botFailure('training.link', 'telegram', started, error);
  }
}

// Initial poll, vote redraw and organizer edits must keep the same opt-in link.
// A failed identity lookup never blocks posting the attendance buttons.
export function withTrainingLink(buttons: InlineKeyboard) {
  return startUrl && buttons.length
    ? [...buttons, [{ text: 'Activează mesajele private', url: startUrl }]]
    : buttons;
}

type TrainingMessage = {
  session: string;
  recipient: string;
  kind: 'confirmation' | 'reminder';
  date: string;
  time: string;
  location: string;
};

function message(item: TrainingMessage) {
  const intro = item.kind === 'confirmation'
    ? '✅ Te-ai înscris la antrenamentul Run + Lift!'
    : '⏰ Ne vedem în curând la antrenamentul Run + Lift!';
  return [
    intro, '📅 ' + dayLabel(item.date) + ' · ' + item.time, '📍 ' + item.location,
    '', 'Dacă nu mai poți veni, schimbă răspunsul în sondajul din grup.',
    'Poți opri mesajele automate cu /stop.',
  ].join('\n');
}

async function rpc(name: string, args: Record<string, unknown>) {
  const { data, error } = await withinDeadline(5000, signal =>
    createAdminClient().schema('runlift').rpc(name, args).abortSignal(signal));
  if (error) throw error;
  return data;
}

async function deliver(item: TrainingMessage, group: string) {
  const id = Number(item.recipient);
  if (!Number.isSafeInteger(id) || id <= 0) return 'failed';
  if (!await currentTelegramMember(group, id)) return 'failed';
  try {
    const reply = await sendMessage(id, message(item));
    if (reply.ok && (reply.result?.message_id ?? 0) > 0) return 'sent';
    if (!reply.ok && reply.error_code && reply.error_code < 500) return 'failed';
  } catch {
    // A transport failure does not prove the recipient missed the message.
  }
  return 'unknown';
}

// A group vote is already committed. Never ask Telegram to redeliver the
// webhook if a private follow-up fails. The minute tick also finds fresh votes.
let draining = false;
export async function trainingMessages(user: number | null = null, session: string | null = null) {
  const group = process.env.TELEGRAM_GROUP_CHAT_ID;
  if (!group || !/^-\d+$/.test(group) || (user === null && draining)) return;
  if (user === null) draining = true;
  const started = performance.now();
  try {
    for (let i = 0; i < (user === null ? 25 : 1); i++) {
      const item = await rpc('claim_training_dm', {
        p_group: group, p_user: user, p_session: session,
      }) as TrainingMessage | null;
      if (!item) break;
      if (user !== null && Number(item.recipient) !== user) break;
      const outcome = await deliver(item, group).catch(error => {
        botFailure('training.membership', 'telegram', started, error);
        return 'failed';
      });
      await rpc('finish_training_dm', {
        p_session: item.session, p_user: item.recipient, p_kind: item.kind, p_outcome: outcome,
      });
    }
  } catch (error) {
    botFailure('training.dispatch', 'supabase', started, error);
  } finally {
    if (user === null) draining = false;
  }
}
