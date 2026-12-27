// Messages between a member and the organizers, one conversation per member,
// shared with the website account and the admin. A member writes with /scrie, a
// button, or simply by writing to the bot and confirming. Every organizer gets
// the message with a "Răspunde" button. Nothing here writes to the group.
import { createHash } from 'node:crypto';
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
  write(telegramId: number, session: string | null, text: string | null, request: string | null): Promise<{ status: Status; date: string | null }>;
  /** Without a text it only tells the state of the conversation. */
  reply(message: string, author: string, text: string | null, request: string | null): Promise<Reply>;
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

type Waiting = { expires: number } & (
  | { kind: 'message'; session: string | null }
  /** `answer` is what another organizer had already replied when this one started. */
  | { kind: 'reply'; message: string; answer?: string }
  /** Text written without a button: it goes only after a confirmation. */
  | { kind: 'offer'; text: string; request: string });
type Callback = Pick<NonNullable<TgUpdate['callback_query']>, 'id' | 'from' | 'data' | 'message'>;

/** Names one Telegram message, so a redelivered update never saves it twice and two quick messages never share a name. */
const requestFor = (chat: number, messageId: number): string =>
  createHash('md5').update(`${chat}/${messageId}`).digest('hex').replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');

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
  const expires = () => now() + DRAFT_TTL_MS;
  const tooLong = (text: string) => `Mesajul are ${text.length} de caractere. Scrie cel mult ${MAX_TEXT}.`;

  async function open(chat: number, session: string | null = null): Promise<void> {
    const { status, date } = await ports.write(chat, session, null, null);
    if (status === 'too_many' || status === 'not_member') { await say(chat, REFUSED[status]); return; }
    await ports.closeForms(chat);
    waiting.set(chat, { kind: 'message', session, expires: expires() });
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

  async function save(chat: number, session: string | null, text: string, request: string): Promise<void> {
    const { status } = await ports.write(chat, session, text, request);
    if (status === 'too_many' || status === 'not_member') { await say(chat, REFUSED[status]); return; }
    await say(chat, 'Am trimis mesajul organizatorilor. Răspunsul îl primești aici.', [[{ text: 'Mai scriu ceva', callback_data: WRITE }]]);
    void deliver();
  }

  async function saveReply(from: { id: number; first_name?: string }, target: Waiting & { kind: 'reply' }, text: string, request: string): Promise<void> {
    const { status, name, telegram, answer } = await ports.reply(target.message, from.first_name ?? 'Un organizator', text, request);
    done(from.id, target);
    if (status !== 'saved') { await say(from.id, status === 'unreachable' ? UNREACHABLE : 'Mesajul nu mai există.'); return; }
    await say(from.id, [
      telegram ? `Am trimis răspunsul pentru ${name}.` : `Am salvat răspunsul. ${name} îl vede în contul de pe site.`,
      ...(answer && answer.text !== target.answer ? ['', `Între timp i-a răspuns și ${answer.author}: „${answer.text}”`] : []),
    ].join('\n'), [[{ text: 'Mai scriu ceva', callback_data: `tr:${target.message}` }]]);
    void deliver();
  }

  /** Text that came without a button: ask before showing it to anyone. Several messages in a row go as one. */
  async function offer(chat: number, text: string, messageId: number): Promise<void> {
    const before = waiting.get(chat);
    const all = before?.kind === 'offer' && before.expires > now() ? `${before.text}\n${text}` : text;
    if (all.length > MAX_TEXT) { await say(chat, tooLong(all)); return; }
    const request = requestFor(chat, messageId);
    waiting.set(chat, { kind: 'offer', text: all, request, expires: expires() });
    await say(chat, `${all === text ? 'Trimit mesajul acesta' : 'Trimit mesajele acestea'} organizatorilor? Numai ei văd ce ai scris, cu numele tău.`,
      [[{ text: 'Trimite', callback_data: `tm:ok:${request}` }, { text: 'Nu', callback_data: 'tm:no' }]]);
  }

  return {
    deliver,
    open,
    offer,
    /** Another private button was tapped: the next message is no longer ours. */
    close: (chat: number) => { waiting.delete(chat); },

    /** Answers false when the text is neither /scrie nor something this chat was asked for. */
    async text(from: { id: number; first_name?: string }, text: string, messageId: number): Promise<boolean> {
      if (/^\/(?:start(?:@\w+)?\s+)?scrie(?:@\w+)?$/i.test(text)) { await open(from.id); return true; }
      const inline = /^\/scrie(?:@\w+)?\s+([\s\S]+)$/i.exec(text)?.[1];
      if (inline) { await offer(from.id, inline, messageId); return true; }
      const target = waiting.get(from.id);
      if (!target || target.kind === 'offer') return false;
      if (text.startsWith('/')) { waiting.delete(from.id); return false; }
      if (target.expires <= now()) {
        waiting.delete(from.id);
        await say(from.id, 'Au trecut 15 minute, așa că mesajul nu a plecat. Apasă din nou butonul și trimite-l.');
      } else if (!text) await say(from.id, 'Pot trimite doar text. Scrie mesajul aici.', CANCEL);
      else if (text.length > MAX_TEXT) await say(from.id, tooLong(text), CANCEL);
      else if (target.kind === 'reply') await saveReply(from, target, text, requestFor(from.id, messageId));
      else {
        await save(from.id, target.session, text, requestFor(from.id, messageId));
        done(from.id, target);
      }
      return true;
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
        const offerNow = target?.kind === 'offer' && target.expires > now() ? target : undefined;
        const chosen = offerNow?.request === offered ? offerNow : undefined;
        // Taken before anything else: a second tap finds nothing, and text written meanwhile starts a new question.
        if (chosen) waiting.delete(chat);
        await toast(cb.id, chosen ? undefined : offerNow ? 'Ai mai scris între timp. Apasă „Trimite” sub ultima întrebare, cu tot ce ai scris.'
          : 'Mesajul a plecat deja sau a expirat. Scrie-l din nou dacă e nevoie.');
        if (!chosen) return;
        try {
          await save(chat, null, chosen.text, offered);
        } catch (error) {
          // Telegram delivers the tap again.
          if (!waiting.has(chat)) waiting.set(chat, chosen);
          throw error;
        }
      } else if (inPrivate && message && ports.organizers().includes(chat)) {
        const { status, name, answer } = await ports.reply(message, '', null, null);
        await toast(cb.id, status === 'missing' ? 'Mesajul nu mai există.' : undefined);
        if (status === 'missing') return;
        await ports.closeForms(chat);
        waiting.set(chat, { kind: 'reply', message, answer: answer?.text, expires: expires() });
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
