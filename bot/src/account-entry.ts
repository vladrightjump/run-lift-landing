// "Contul meu": a one-time link that opens the website account of the person
// who asks. For an event, the same link continues to the registration form. It
// is sent only in the private chat, as a button. The database decides who may
// have one (public.issue_member_entry); the bot only makes sure that the
// recorded group membership is fresh.
import { botFailure, unreportedFailure } from './lib/log.js';
import { ensureMember, membershipState, recordMembership } from './lib/membership.js';
import { createAdminClient } from './lib/supabase.js';
import { answerCallbackQuery, getChatMember, sendMessage, type InlineKeyboard, type TelegramMember } from './lib/telegram.js';
import type { TgUpdate } from './webhook.js';

type User = TelegramMember['user'];
type Entry = { status: 'ready'; code: string } | { status: 'not_member' };

const SITE = 'https://parktraining.fit/cont';

/** Asks for a fresh link when tapped: a link placed in an older message would have expired. */
export const ACCOUNT_BUTTON = { text: 'Contul meu', callback_data: 'ct:open' };

export interface AccountEntryPorts {
  /** Asks Telegram, records the answer and keeps a member record for people in the group. */
  refresh(user: User): Promise<void>;
  issue(telegramId: number): Promise<Entry>;
  send(id: number, text: string, keyboard?: InlineKeyboard | { text: string; url: string }[][]): Promise<unknown>;
  answer(id: string): Promise<unknown>;
}

const livePorts = (): AccountEntryPorts => ({
  async refresh(user) {
    const group = process.env.TELEGRAM_GROUP_CHAT_ID;
    if (!group) return;
    const observedAt = new Date().toISOString();
    const result = await getChatMember(group, user.id);
    if (!result.ok || !result.result || result.result.user.id !== user.id) throw new Error('Membership unavailable');
    await recordMembership(group, result.result, observedAt);
    if (membershipState(result.result) === 'in_group') await ensureMember(user, false);
  },
  async issue(telegramId) {
    const { data, error } = await createAdminClient().rpc('issue_member_entry', { p_telegram_id: telegramId });
    if (error) throw error;
    return data as Entry;
  },
  send: (id, text, keyboard) => sendMessage(id, text, keyboard ? { reply_markup: { inline_keyboard: keyboard } } : undefined),
  answer: (id) => answerCallbackQuery(id),
});

async function openAccount(user: User, ports: AccountEntryPorts, event = false): Promise<void> {
  const started = performance.now();
  // Without an answer from Telegram, the last recorded state decides.
  await ports.refresh(user).catch((error) => botFailure('account_entry.membership', 'telegram', started, error));
  let entry: Entry;
  try {
    entry = await ports.issue(user.id);
  } catch (error) {
    unreportedFailure('account_entry.issue', started, error);
    await ports.send(user.id, 'Nu am putut pregăti linkul acum. Încearcă din nou peste un minut.');
    return;
  }
  if (entry.status === 'not_member') {
    await ports.send(user.id, event
      ? 'Linkul personal e doar pentru membrii grupului de antrenament. Te poți înscrie direct pe parktraining.fit/inscriere.'
      : 'De aici își pot deschide un cont doar membrii actuali ai grupului de antrenament. Dacă ai deja cont cu email, intră pe parktraining.fit/cont.');
    return;
  }
  if (event) {
    await ports.send(user.id, 'Linkul tău de înscriere e gata. Îți deschide contul de pe site și te duce la formular. Locul e al tău după ce îl trimiți.\n\nMerge o singură dată, în următoarele 10 minute. Nu îl trimite altcuiva.',
      [[{ text: 'Înscrie-mă la eveniment', url: `${SITE}?eveniment#intra=${entry.code}` }]]);
    return;
  }
  await ports.send(user.id, 'Linkul tău personal e gata. Merge o singură dată, în următoarele 10 minute. Nu îl trimite altcuiva: deschide contul tău.',
    [[{ text: 'Deschide contul meu', url: `${SITE}#intra=${entry.code}` }]]);
}

export async function accountEntryText(user: User, text: string, ports = livePorts()): Promise<boolean> {
  const target = /^\/(?:start(?:@\w+)?\s+)?(cont|eveniment)(?:@\w+)?$/i.exec(text)?.[1];
  if (!target) return false;
  await openAccount(user, ports, target.toLowerCase() === 'eveniment');
  return true;
}

export async function accountEntryCallback(
  cb: Pick<NonNullable<TgUpdate['callback_query']>, 'id' | 'from' | 'message'>, ports = livePorts(),
): Promise<void> {
  await ports.answer(cb.id);
  if (cb.message?.chat.id === cb.from.id) await openAccount(cb.from, ports);
}
