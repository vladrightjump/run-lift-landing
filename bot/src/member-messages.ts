// Messages between a member and the organizers, one conversation per member,
// shared with the website account and the admin. A member writes with /scrie, a
// button, or simply by writing to the bot and confirming. Every organizer gets
// the message with a "Răspunde" button. Nothing here writes to the group.
import { randomUUID } from 'node:crypto';
import { withinDeadline } from './lib/deadline.js';
import { DRAFT_TTL_MS } from './lib/drafts.js';
import { botFailure } from './lib/log.js';
import { alertAdmins } from './lib/notify.js';
import { organizerIds } from './lib/organizers.js';
import { dayLabel } from './lib/poll-text.js';
import { createAdminClient } from './lib/supabase.js';
import { answerCallbackQuery, sendMessage, type InlineKeyboard } from './lib/telegram.js';
import { memberForms } from './member-forms.js';
import { EFFORTS } from './training-efforts.js';
import type { TgUpdate } from './webhook.js';

type Status = 'open' | 'saved' | 'too_many' | 'not_member';
type Reply = {
  status: 'open' | 'saved' | 'missing' | 'unreachable'; name?: string;
  /** The reply goes to Telegram too, not only to the website account. */
  telegram?: boolean;
  /** What an organizer already answered after this message. */
  answer?: { author: string; text: string } | null;
};
type Outgoing = {
  id: string; text: string; name: string; recipient: string | null;
  /** The organizer's name; null when the member wrote. */
  author: string | null;
  date: string | null; effort: number | null;
};

export interface MemberMessagesPorts {
  claim(): Promise<Outgoing | null>;
  delivered(id: string, ok: boolean): Promise<unknown>;
  /** Without a text it only tells whether the person may write. */
  write(telegramId: number, session: string | null, text: string | null, request: string): Promise<{ status: Status; date: string | null }>;
  /** Without a text it only tells the state of the conversation. */
  reply(message: string, author: string, text: string | null, request: string): Promise<Reply>;
  send(chat: number, text: string, keyboard?: InlineKeyboard): Promise<{ ok: boolean }>;
  toast(id: string, text?: string): Promise<unknown>;
  organizers(): number[];
  alert(text: string): Promise<unknown>;
  closeForms(id: number): Promise<void>;
}

const MAX_TEXT = 1000;
const UUID = '[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}';
const CANCEL: InlineKeyboard = [[{ text: 'Renunță', callback_data: 'tm:no' }]];
const WRITE = 'tm:w';
const REFUSED = {
  too_many: 'Ai trimis deja 20 de mesaje astăzi. Pentru mai mult, vorbește direct cu un organizator.',
  not_member: 'Nu te găsesc printre membrii grupului. Apasă „Vin” la un sondaj din grup, apoi încearcă din nou.',
};
const UNREACHABLE = 'Nu mai am pe unde să-i trimit răspunsul: a oprit mesajele botului sau a plecat din grup și nu are cont pe site.';

async function rpc(name: string, args: Record<string, unknown> = {}) {
  const { data, error } = await withinDeadline(5000, signal =>
    createAdminClient().schema('runlift').rpc(name, args).abortSignal(signal));
  if (error) throw error;
  return data;
}

const livePorts: MemberMessagesPorts = {
  claim: () => rpc('claim_member_message') as Promise<Outgoing | null>,
  delivered: (id, ok) => rpc('member_message_delivered', { p_id: id, p_ok: ok }),
  write: (telegramId, session, text, request) => rpc('telegram_message', {
    p_telegram: telegramId, p_session: session, p_text: text, p_request: request,
  }) as ReturnType<MemberMessagesPorts['write']>,
  reply: (message, author, text, request) => rpc('telegram_message_reply', {
    p_id: message, p_author: author, p_text: text, p_request: request,
  }) as Promise<Reply>,
  send: (chat, text, keyboard) => sendMessage(chat, text, keyboard ? { reply_markup: { inline_keyboard: keyboard } } : {}),
  toast: (id, text) => answerCallbackQuery(id, text),
  organizers: () => organizerIds(),
  alert: alertAdmins,
  closeForms: (id) => memberForms.close(id),
};

/** `request` names one message, so a repeated save never writes it twice. */
type Waiting = { request: string; expires: number } & (
  | { kind: 'message'; session: string | null }
  | { kind: 'reply'; message: string }
  /** Text written without a button: it goes only after a confirmation. */
  | { kind: 'offer'; text: string });
type Callback = Pick<NonNullable<TgUpdate['callback_query']>, 'id' | 'from' | 'data' | 'message'>;

export function createMemberMessages(ports: MemberMessagesPorts = livePorts, now: () => number = Date.now) {
  // What each private chat is in the middle of. A restart loses it, and the
  // person taps the button again.
  const waiting = new Map<number, Waiting>();
  let delivering = false;

  const say = async (chat: number, text: string, keyboard?: InlineKeyboard): Promise<boolean> => {
    const started = performance.now();
    try {
      const reply = await ports.send(chat, text, keyboard);
      if (!reply.ok) throw reply;
      return true;
    } catch (error) {
      botFailure('member_messages.say', 'telegram', started, error);
      return false;
    }
  };
  const toast = (id: string, text?: string) =>
    ports.toast(id, text).catch(error => botFailure('member_messages.toast', 'telegram', performance.now(), error));

  // A button tapped while the text was being saved opened something newer: keep it.
  const done = (chat: number, target: Waiting) => { if (waiting.get(chat) === target) waiting.delete(chat); };
  const fresh = () => ({ request: randomUUID(), expires: now() + DRAFT_TTL_MS });
  const tooLong = (text: string) => `Mesajul are ${text.length} de caractere. Scrie cel mult ${MAX_TEXT}.`;

  async function open(chat: number, session: string | null = null): Promise<void> {
    const { status, date } = await ports.write(chat, session, null, randomUUID());
    if (status === 'too_many' || status === 'not_member') { await say(chat, REFUSED[status]); return; }
    await ports.closeForms(chat);
    waiting.set(chat, { kind: 'message', session, ...fresh() });
    await say(chat, [
      date ? `Cum a fost antrenamentul de ${dayLabel(date)}? Scrie într-un mesaj ce a mers, ce te-a durut sau ce ai vrea altfel.`
        : 'Scrie mesajul pentru organizatori, într-un singur mesaj.',
      '', 'Îl văd doar organizatorii, cu numele tău. Îți confirm când a plecat, iar răspunsul îl primești tot aici.',
    ].join('\n'), CANCEL);
  }

  /** Sends what waits, each message once. What Telegram refuses stays in the admin and in the account. */
  async function deliver(): Promise<void> {
    if (delivering) return;
    delivering = true;
    const started = performance.now();
    try {
      for (let i = 0; i < 25; i++) {
        const item = await ports.claim();
        if (!item) return;
        if (item.author === null) {
          const about = item.date ? `, după antrenamentul de ${dayLabel(item.date)}${item.effort ? ` (${EFFORTS[item.effort - 1]})` : ''}` : '';
          await Promise.all(ports.organizers().map(id => say(id, `💬 ${item.name}${about}:\n\n${item.text}`,
            [[{ text: 'Răspunde', callback_data: `tr:${item.id}` }]])));
          continue;
        }
        const sent = item.recipient !== null && await say(Number(item.recipient), `💬 ${item.author}, organizator:\n\n${item.text}`,
          [[{ text: 'Răspunde', callback_data: WRITE }]]);
        await ports.delivered(item.id, sent);
        if (!sent) await ports.alert(`Mesajul pentru ${item.name} poate n-a ajuns pe Telegram. Dacă are cont pe site, îl vede acolo.`);
      }
    } catch (error) {
      botFailure('member_messages.deliver', 'supabase', started, error);
    } finally {
      delivering = false;
    }
  }

  async function save(chat: number, target: Waiting, session: string | null, text: string): Promise<void> {
    const { status } = await ports.write(chat, session, text, target.request);
    done(chat, target);
    if (status === 'too_many' || status === 'not_member') { await say(chat, REFUSED[status]); return; }
    await say(chat, 'Am trimis mesajul organizatorilor. Răspunsul îl primești aici.', [[{ text: 'Mai scriu ceva', callback_data: WRITE }]]);
    void deliver();
  }

  async function saveReply(from: { id: number; first_name?: string }, target: Waiting & { kind: 'reply' }, text: string): Promise<void> {
    const { status, name, telegram } = await ports.reply(target.message, from.first_name ?? 'Un organizator', text, target.request);
    done(from.id, target);
    await say(from.id, status === 'missing' ? 'Mesajul nu mai există.' : status === 'unreachable' ? UNREACHABLE
      : telegram ? `Am trimis răspunsul pentru ${name}.` : `Am salvat răspunsul. ${name} îl vede în contul de pe site.`);
    if (status === 'saved') void deliver();
  }

  return {
    deliver,
    open,
    /** Another private button was tapped: the next message is no longer ours. */
    close: (chat: number) => { waiting.delete(chat); },

    /** Answers false when the text is neither /scrie nor something this chat was asked for. */
    async text(from: { id: number; first_name?: string }, text: string): Promise<boolean> {
      if (/^\/(?:start(?:@\w+)?\s+)?scrie(?:@\w+)?$/i.test(text)) { await open(from.id); return true; }
      const target = waiting.get(from.id);
      if (!target || target.kind === 'offer') return false;
      if (text.startsWith('/')) { waiting.delete(from.id); return false; }
      if (target.expires <= now()) {
        waiting.delete(from.id);
        await say(from.id, 'Au trecut 15 minute, așa că mesajul nu a plecat. Apasă din nou butonul și trimite-l.');
      } else if (!text) await say(from.id, 'Pot trimite doar text. Scrie mesajul aici.', CANCEL);
      else if (text.length > MAX_TEXT) await say(from.id, tooLong(text), CANCEL);
      else if (target.kind === 'reply') await saveReply(from, target, text);
      else await save(from.id, target, target.session, text);
      return true;
    },

    /** A member wrote to the bot without a button: ask before showing it to anyone. Several messages in a row go as one. */
    async offer(chat: number, text: string): Promise<void> {
      if (ports.organizers().includes(chat)) return;
      const before = waiting.get(chat);
      const offer = before?.kind === 'offer' && before.expires > now() ? { ...before, text: `${before.text}\n${text}` } : { kind: 'offer' as const, text, ...fresh() };
      if (offer.text.length > MAX_TEXT) { await say(chat, tooLong(offer.text)); return; }
      waiting.set(chat, offer);
      await say(chat, `${offer.text === text ? 'Trimit mesajul acesta' : 'Trimit mesajele acestea'} organizatorilor? Numai ei văd ce ai scris, cu numele tău.`,
        [[{ text: 'Trimite', callback_data: `tm:ok:${offer.request}` }, { text: 'Nu', callback_data: 'tm:no' }]]);
    },

    async callback(cb: Callback): Promise<void> {
      const data = cb.data ?? '';
      const chat = cb.from.id;
      const inPrivate = cb.message?.chat.id === chat;
      const target = waiting.get(chat);
      const message = new RegExp(`^tr:(${UUID})$`).exec(data)?.[1];
      const offered = /^tm:ok:(.+)$/.exec(data)?.[1];
      if (inPrivate && data === WRITE) {
        await toast(cb.id);
        await open(chat);
      } else if (inPrivate && offered) {
        const valid = target?.kind === 'offer' && target.request === offered && target.expires > now();
        await toast(cb.id, valid ? undefined : 'Mesajul a plecat deja sau a expirat. Scrie-l din nou dacă e nevoie.');
        if (valid) await save(chat, target, null, target.text);
      } else if (inPrivate && message && ports.organizers().includes(chat)) {
        const { status, name, answer } = await ports.reply(message, '', null, randomUUID());
        await toast(cb.id, status === 'missing' ? 'Mesajul nu mai există.' : undefined);
        if (status === 'missing') return;
        await ports.closeForms(chat);
        waiting.set(chat, { kind: 'reply', message, ...fresh() });
        await say(chat, [
          ...(answer ? [`${answer.author} i-a răspuns deja: „${answer.text}”`, ''] : []),
          `Scrie răspunsul pentru ${name}. Îl primește în privat, cu numele tău. Îți confirm când a plecat.`,
        ].join('\n'), CANCEL);
      } else {
        const cancelled = inPrivate && data === 'tm:no' && waiting.delete(chat);
        await toast(cb.id, cancelled ? 'Am renunțat.' : undefined);
      }
    },
  };
}

export const memberMessages = createMemberMessages();
