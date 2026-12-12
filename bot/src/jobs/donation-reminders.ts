import { withinDeadline } from '../lib/deadline.js';
import { currentTelegramMember } from '../lib/membership.js';
import { createAdminClient } from '../lib/supabase.js';
import { sendMessage } from '../lib/telegram.js';
import { todayInTz } from '../lib/tz.js';

export async function donationRpc<T>(fn: string, args: Record<string, unknown> = {}) {
  const { data, error } = await withinDeadline(7000, signal =>
    createAdminClient().schema('runlift').rpc(fn, args).abortSignal(signal));
  if (error) throw error;
  return data as T;
}

type Reminder = { month: string; id: string; message: string };
async function deliver(item: Reminder, group: string) {
  const id = Number(item.id);
  if (!Number.isSafeInteger(id) || id <= 0 || !/^-\d+$/.test(group)) return 'failed';
  const member = await currentTelegramMember(group, id).catch(() => null);
  if (!member || todayInTz().slice(0, 7) !== item.month.slice(0, 7)) return 'failed';
  try {
    const response = await sendMessage(id, item.message, { link_preview_options: { is_disabled: true } });
    if (response.ok && (response.result?.message_id ?? 0) > 0) return 'sent';
    if (!response.ok && response.error_code && response.error_code < 500) return 'failed';
  } catch {
    // A timed-out send may have reached the member.
  }
  return 'unknown';
}

let running = false;
export async function donationReminders(group: string | undefined) {
  if (running || !group || todayInTz() < '2027-01-01') return;
  running = true;
  try {
    for (let i = 0; i < 10; i++) {
      const item = await donationRpc<Reminder | null>('claim_donation');
      if (!item) break;
      await donationRpc('finish_donation', {
        p_month: item.month, p_id: item.id, p_status: await deliver(item, group),
      });
    }
  } finally {
    running = false;
  }
}
