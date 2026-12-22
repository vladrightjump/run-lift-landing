// Links a website account to the Telegram person who opens the one-time link
// from /cont. The first step only shows whose account it is: a link received
// from someone else shows a foreign address, and the person declines.
import { createAdminClient } from './lib/supabase.js';
import { answerCallbackQuery, editMessageText, sendMessage, type InlineKeyboard } from './lib/telegram.js';
import type { TgUpdate } from './webhook.js';

type LinkResult = { status: 'confirm' | 'linked' | 'expired' | 'not_member' | 'taken'; email?: string };

export interface AccountLinkPorts {
  link(code: string, telegramId: number, confirm: boolean): Promise<LinkResult>;
  send(id: number, text: string, keyboard?: InlineKeyboard): Promise<unknown>;
  answer(id: string): Promise<unknown>;
  edit(chatId: number, messageId: number, text: string): Promise<unknown>;
}

const TEXT: Record<Exclude<LinkResult['status'], 'confirm'>, string> = {
  linked: '✅ Gata, contul de pe site e conectat. Revino în pagina contului ca să confirmi antrenamentele și să-ți vezi progresul.',
  expired: 'Linkul a expirat sau a fost deja folosit. Apasă din nou „Conectează Telegram” în contul de pe site.',
  not_member: 'Nu te găsesc printre membrii grupului de antrenament. Apasă „Vin” la un sondaj din grup, apoi încearcă din nou.',
  taken: 'Contul tău de Telegram este deja conectat la alt cont de pe site. Scrie /cont ca să-l deschizi, apoi adaugă-ți emailul în tabul Cont: site-ul îți propune să unească cele două conturi.',
};

const livePorts = (): AccountLinkPorts => ({
  async link(code, telegramId, confirm) {
    const { data, error } = await createAdminClient().rpc('link_member_account', {
      p_code: code, p_telegram_id: telegramId, p_confirm: confirm,
    });
    if (error) throw error;
    return data as LinkResult;
  },
  send: (id, text, keyboard) => sendMessage(id, text, keyboard ? { reply_markup: { inline_keyboard: keyboard } } : undefined),
  answer: (id) => answerCallbackQuery(id),
  edit: (chatId, messageId, text) => editMessageText(chatId, messageId, text),
});

export async function accountLinkText(fromId: number, text: string, ports = livePorts()): Promise<boolean> {
  const code = /^\/start(?:@\w+)?\s+cont_([0-9a-f]{32})$/.exec(text)?.[1];
  if (!code) return false;
  const result = await ports.link(code, fromId, false);
  if (result.status !== 'confirm') {
    await ports.send(fromId, TEXT[result.status]);
    return true;
  }
  await ports.send(fromId, `Conectezi acest Telegram la contul de pe site ${result.email}?\n\nConfirmă doar dacă e adresa ta: contul va vedea prezențele tale.`, [[
    { text: 'Da, e contul meu', callback_data: `ac:ok:${code}` },
    { text: 'Nu', callback_data: 'ac:no' },
  ]]);
  return true;
}

export async function accountLinkCallback(
  cb: Pick<NonNullable<TgUpdate['callback_query']>, 'id' | 'from' | 'data' | 'message'>, ports = livePorts(),
): Promise<void> {
  const fromId = cb.from.id;
  const code = /^ac:ok:([0-9a-f]{32})$/.exec(cb.data ?? '')?.[1];
  const text = code ? TEXT[(await ports.link(code, fromId, true)).status as keyof typeof TEXT]
    : 'Am renunțat. Contul nu a fost conectat.';
  await ports.answer(cb.id);
  if (cb.message) await ports.edit(fromId, cb.message.message_id, text);
  else await ports.send(fromId, text);
}
