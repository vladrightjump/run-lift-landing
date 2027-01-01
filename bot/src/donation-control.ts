import { randomUUID } from 'node:crypto';
import { donationRpc } from './jobs/donation-reminders.js';
import { deliveryLabel, donorLabel, donorStatus, localDate, monthName, registerInfo,
  type Change, type Donor, type Register } from './lib/donations.js';
import { organizerIds } from './lib/organizers.js';
import { answerCallbackQuery, editMessageText, sendMessage, type InlineKeyboard } from './lib/telegram.js';
import type { TgUpdate } from './webhook.js';

type Action = () => Promise<void>;
type Card = {
  key: string;
  expires: number;
  buttons: Action[];
  input?: (text: string) => Promise<void>;
};
const cards = new Map<number, Card>();

// Only the most recent card in the organizer's own chat can be used.
// The callback contains no member information or client-controlled changes.
async function show(id: number, month: string | null, messageId?: number, change?: Change, revision?: number) {
  let d: Register;
  try {
    d = await donationRpc<Register>('donations', {
      p_month: month, p_change: change ? { ...change, revision } : {},
    });
  } catch (err) {
    if (change && (err as { code?: string })?.code === 'P0001') {
      await sendMessage(id, 'Lista sau ora s-a schimbat. Verifică din nou cu /donation înainte de confirmare.');
      return;
    }
    throw new Error('Redeschide /donation și verifică lista.', { cause: err });
  }
  const info = registerInfo(d);
  const title = 'Donații · ' + monthName(d.month);
  const card: Card = { key: randomUUID().slice(0, 12), expires: Date.now() + 900000, buttons: [] };
  const kb: InlineKeyboard = [];
  const button = (text: string, action: Action) => ({
    text, callback_data: 'dn:' + card.key + ':' + (card.buttons.push(action) - 1),
  });
  const row = (text: string, action: Action) => kb.push([button(text, action)]);
  async function render(text: string) {
    cards.set(id, card);
    const opts = { reply_markup: { inline_keyboard: kb }, link_preview_options: { is_disabled: true } };
    if (messageId && (await editMessageText(id, messageId, text, opts)).ok) return;
    const sent = await sendMessage(id, text, opts);
    if (!sent.ok) throw new Error('Card indisponibil');
    messageId = sent.result?.message_id;
  }
  function reset() {
    kb.length = 0;
    card.key = randomUUID().slice(0, 12);
    card.buttons = [];
    card.input = undefined;
  }
  const refresh = () => show(id, d.month, messageId);
  const back = () => row('‹ Înapoi la listă', refresh);
  function preview(text: string, edit: Change) {
    reset();
    row('Confirmă', () => show(id, d.month, messageId, edit, d.revision));
    back();
    return render(title + '\n\n' + text);
  }
  function calendar(first: string, last: string, pick: (date: string) => Promise<void>) {
    for (let day = Number(first.slice(-2)), i = 0; day <= Number(last.slice(-2)); day++, i++) {
      if (i % 6 === 0) kb.push([]);
      const date = d.month.slice(0, 8) + String(day).padStart(2, '0');
      kb[kb.length - 1].push(button(String(day), () => pick(date)));
    }
  }
  function member(m: Donor) {
    reset();
    const edit = (date: string | null, excluded: boolean) => preview(
      donorLabel(m) + ' · ' + donorStatus({ ...m, date, excluded }) +
        (m.delivery === 'queued' ? '\nReminderul programat se anulează pentru această persoană.' : ''),
      { action: 'member', id: m.id, date, excluded });
    if (!info.future && !m.excluded && m.delivery !== 'sending') {
      if (!info.past) row('A donat azi', () => edit(d.today, false));
      row('Alege data donației', async () => {
        reset();
        calendar(d.month, info.past ? info.lastDay : d.today, date => edit(date, false));
        back();
        await render(title + '\n' + donorLabel(m) + ' · Alege ziua');
      });
    }
    if (m.delivery !== 'sending') {
      if (m.date || m.excluded) row('Revino la „În așteptare”', () => edit(null, false));
      else row('Exceptat luna aceasta', () => edit(null, true));
    }
    if (!info.past && info.recipients.includes(m)) row('Reminder privat', () => reminders([m]));
    back();
    return render([title, donorLabel(m), donorStatus(m), deliveryLabel(m)].join('\n'));
  }
  function reminders(people: Donor[]) {
    reset();
    const names = people.map(m => donorLabel(m).slice(0, 48)).join(', ');
    const summary = 'Mesaj privat · ' + people.length + '\n' + names.slice(0, 2600) +
      (names.length > 2600 ? '…' : '') + '\n\n' + d.message;
    const ask = (date: string | null) => preview(summary + '\n\n' +
      (date ? localDate(date) + ' la 10:00, Chișinău' : 'Trimite acum?'),
      { action: 'remind', ids: people.map(m => m.id), date });
    if (!info.future) row('Trimite acum', () => ask(null));
    if (info.firstSchedule <= info.lastDay) row('Programează la 10:00', async () => {
      reset();
      calendar(info.firstSchedule, info.lastDay, ask);
      back();
      await render(title + '\nAlege o zi cu ora 10:00 în viitor (Chișinău).');
    });
    back();
    return render(title + '\n' + summary);
  }
  function settings() {
    reset();
    if (!info.queued && !info.past) row('Modifică textul', async () => {
      reset();
      card.input = async text => {
        if (text.length > 600) return render('Text prea lung. Scrie cel mult 600 de caractere.');
        return preview(text, { action: 'message', message: text });
      };
      back();
      await render('Scrie mesajul privat pentru ' + monthName(d.month) + ' (maximum 600 de caractere).');
    });
    if (info.queued) row('Anulează programările', () =>
      preview('Anulezi cele ' + info.queued + ' mesaje în așteptare?', { action: 'cancel' }));
    back();
    return render(title + '\n\n' + d.message + '\n\n' +
      (info.queued ? 'Anulează programările înainte de a schimba textul.\n' : '') +
      'Membrii activează mesajele prin /start în privat. Un singur reminder livrat de persoană pe lună.');
  }
  function list(members: Donor[], page = 0) {
    reset();
    const visible = members.slice(page * 6, page * 6 + 6);
    for (const m of visible) row(donorLabel(m).slice(0, 40) + ' · ' + donorStatus(m), () => member(m));
    if (page) row('‹ Pagina anterioară', () => list(members, page - 1));
    if ((page + 1) * 6 < members.length) row('Pagina următoare ›', () => list(members, page + 1));
    back();
    return render([title, ...visible.map(m => donorLabel(m).slice(0, 70) + ' · ' + deliveryLabel(m))].join('\n'));
  }
  const nav = [];
  if (info.previous) nav.push(button('‹ ' + monthName(info.previous), () => show(id, info.previous, messageId)));
  if (info.next) nav.push(button(monthName(info.next) + ' ›', () => show(id, info.next, messageId)));
  if (nav.length) kb.push(nav);
  if (!info.past && (!d.revision || d.newCount)) row(d.revision ? 'Adaugă membri noi' : 'Pregătește lista',
    () => preview('Adaugi ' + d.newCount + ' membri activi din grup, fără administratori? Nu pleacă niciun mesaj.', { action: 'sync' }));
  if (d.members.length) row('Toți membrii · ' + d.members.length, () => list(d.members));
  if (info.pending.length) row('În așteptare · ' + info.pending.length, () => list(info.pending));
  if (info.paid.length) row('Au donat · ' + info.paid.length, () => list(info.paid));
  if (info.recipients.length && !info.past) row('Reminder privat · ' + info.recipients.length, () => reminders(info.recipients));
  if (d.revision) row('Text și programări · ' + info.queued, settings);
  row('Actualizează', refresh);
  return render([title, change ? '✓ Salvat' : '',
    d.revision ? 'Au donat ' + info.paid.length + ' · În așteptare ' + info.pending.length +
      '\nFără mesaje private ' + info.unavailable + ' · Programate ' + info.queued : 'Lista nu este pregătită.',
    info.future ? 'Poți pregăti lista și programa mesaje. Înregistrarea începe la ' + localDate(d.month) + '.' : '',
    info.unavailable ? 'Pentru mesaje private, fiecare membru trimite /start botului.' : '',
  ].filter(Boolean).join('\n'));
}

export async function donationText(id: number, text: string) {
  const command = /^\/donation(?:@\w+)?(?:\s|$)/i.test(text);
  const card = cards.get(id);
  if (text.startsWith('/')) cards.delete(id);
  if (!organizerIds().includes(id)) return command;
  if (command) await show(id, null);
  else if (text && !text.startsWith('/') && card?.input && card.expires > Date.now()) {
    cards.delete(id);
    await card.input(text);
  } else return false;
  return true;
}

export async function donationCallback(cb: NonNullable<TgUpdate['callback_query']>) {
  const id = cb.from.id;
  const card = cards.get(id);
  const [, key, index] = cb.data?.split(':') ?? [];
  const allowed = cb.message?.chat.type === 'private' && cb.message.chat.id === id && organizerIds().includes(id);
  const act = allowed && card && card.expires > Date.now() && card.key === key && /^\d+$/.test(index)
    ? card.buttons[Number(index)] : undefined;
  if (act) cards.delete(id);
  await answerCallbackQuery(cb.id, act ? undefined : 'Redeschide /donation în privat.').catch(() => {});
  if (act) await act();
}
