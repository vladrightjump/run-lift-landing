// After a training: one silent question in the group, and a private line between
// a member and the organizers. The group sees the question, never the answers.
// A tap in the group saves how hard it was; "Scrie-i antrenorului" opens the
// private chat, where the next message becomes a note. The organizers get the
// note with a "Răspunde" button, and their next message goes back to the member.
import { withinDeadline } from './lib/deadline.js';
import { DRAFT_TTL_MS } from './lib/drafts.js';
import { memberFormDeepLink, type MemberFormLinks } from './lib/feedback-invitation.js';
import { botFailure } from './lib/log.js';
import { alertAdmins } from './lib/notify.js';
import { organizerIds } from './lib/organizers.js';
import { dayLabel } from './lib/poll-text.js';
import { createAdminClient } from './lib/supabase.js';
import { answerCallbackQuery, getMe, sendMessage, type InlineKeyboard } from './lib/telegram.js';
import { memberForms } from './member-forms.js';
import type { TgUpdate } from './webhook.js';

type AnswerStatus = 'saved' | 'closed' | 'too_many' | 'not_member';
type NoteMessage = {
  kind: 'note' | 'reply'; id: string; name: string; recipient: string | null; date: string;
  effort: number | null; text: string; reply: string | null; reply_by: string | null;
};
type NoteState = { status: 'missing' | 'open' | 'saved' | 'answered'; name?: string; reply_by?: string | null };

type Keyboard = (InlineKeyboard[number][number] | MemberFormLinks[number][number])[][];

export interface TrainingFeedbackPorts {
  claimQuestion(): Promise<{ session: string; date: string } | null>;
  claimMessage(): Promise<NoteMessage | null>;
  /** Without an effort and a note it only tells whether an answer is still possible. */
  answer(telegramId: number, session: string, effort: number | null, note: string | null): Promise<{ status: AnswerStatus; date: string }>;
  /** Without a text it only tells whether the note still waits for a reply. */
  reply(note: string, author: string, text: string | null): Promise<NoteState>;
  send(chat: number | string, text: string, keyboard?: Keyboard, silent?: boolean): Promise<{ ok: boolean }>;
  toast(id: string, text?: string): Promise<unknown>;
  link(session: string): Promise<string | undefined>;
  organizers(): number[];
  alert(text: string): Promise<unknown>;
  closeForms(id: number): Promise<void>;
}

const EFFORTS = ['Prea ușor', 'Numai bine', 'Greu', 'Prea greu'];
const MAX_TEXT = 600;
const UUID = '[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}';
const CANCEL: InlineKeyboard = [[{ text: 'Renunță', callback_data: 'tf:no' }]];
const REFUSED: Record<Exclude<AnswerStatus, 'saved'>, string> = {
  closed: 'Pentru antrenamentul acesta nu se mai poate răspunde: au trecut două zile.',
  too_many: 'Ai trimis deja cinci note la antrenamentul acesta. Pentru mai mult, vorbește direct cu un organizator.',
  not_member: 'Nu te găsesc printre membrii grupului. Apasă „Vin” la un sondaj din grup, apoi încearcă din nou.',
};

async function rpc(name: string, args: Record<string, unknown> = {}) {
  const { data, error } = await withinDeadline(5000, signal =>
    createAdminClient().schema('runlift').rpc(name, args).abortSignal(signal));
  if (error) throw error;
  return data;
}

const livePorts: TrainingFeedbackPorts = {
  claimQuestion: () => rpc('claim_training_question') as ReturnType<TrainingFeedbackPorts['claimQuestion']>,
  claimMessage: () => rpc('claim_note_message') as Promise<NoteMessage | null>,
  answer: (telegramId, session, effort, note) => rpc('telegram_training_answer', {
    p_telegram: telegramId, p_session: session, p_effort: effort, p_note: note,
  }) as ReturnType<TrainingFeedbackPorts['answer']>,
  reply: (note, author, text) => rpc('telegram_note_reply', { p_id: note, p_author: author, p_text: text }) as Promise<NoteState>,
  send: (chat, text, keyboard, silent) => sendMessage(chat, text, {
    ...(keyboard ? { reply_markup: { inline_keyboard: keyboard } } : {}),
    ...(silent ? { disable_notification: true } : {}),
  }),
  toast: (id, text) => answerCallbackQuery(id, text),
  link: async (session) => memberFormDeepLink(await getMe(), `nota_${session}`),
  organizers: () => organizerIds(),
  alert: alertAdmins,
  closeForms: (id) => memberForms.close(id),
};

type Waiting = { kind: 'note' | 'reply'; id: string; expires: number };
type Callback = Pick<NonNullable<TgUpdate['callback_query']>, 'id' | 'from' | 'data' | 'message'>;

export function createTrainingFeedback(ports: TrainingFeedbackPorts = livePorts, now: () => number = Date.now) {
  // The chats whose next message is a note or a reply. A restart loses them,
  // and the person taps the button again.
  const waiting = new Map<number, Waiting>();
  let delivering = false;

  const say = async (chat: number, text: string, keyboard?: InlineKeyboard) => {
    const started = performance.now();
    try {
      const reply = await ports.send(chat, text, keyboard);
      if (!reply.ok) throw reply;
    } catch (error) {
      botFailure('training_feedback.say', 'telegram', started, error);
    }
  };
  const toast = (id: string, text?: string) =>
    ports.toast(id, text).catch(error => botFailure('training_feedback.toast', 'telegram', performance.now(), error));

  // A button tapped while the text was being saved opened something newer: keep it.
  const done = (chat: number, target: Waiting) => { if (waiting.get(chat) === target) waiting.delete(chat); };

  async function waitFor(chat: number, kind: Waiting['kind'], id: string): Promise<void> {
    await ports.closeForms(chat);
    waiting.set(chat, { kind, id, expires: now() + DRAFT_TTL_MS });
  }

  async function openNote(chat: number, session: string): Promise<void> {
    const { status, date } = await ports.answer(chat, session, null, null);
    if (status !== 'saved') { await say(chat, REFUSED[status]); return; }
    await waitFor(chat, 'note', session);
    await say(chat, [
      `Cum a fost antrenamentul de ${dayLabel(date)}? Scrie într-un mesaj ce a mers, ce te-a durut sau ce ai vrea altfel.`,
      '', 'Organizatorii văd nota cu numele tău. Îți confirm când a plecat, iar răspunsul îl primești tot aici.',
    ].join('\n'), CANCEL);
  }

  /** Sends what waits: notes to the organizers, replies to the members. A claimed message is never sent again. */
  async function deliver(): Promise<void> {
    if (delivering) return;
    delivering = true;
    const started = performance.now();
    try {
      for (let i = 0; i < 25; i++) {
        const item = await ports.claimMessage();
        if (!item) return;
        const day = dayLabel(item.date);
        if (item.kind === 'note') {
          const effort = item.effort ? ` (${EFFORTS[item.effort - 1]})` : '';
          await Promise.all(ports.organizers().map(id => say(id, `💬 ${item.name}, după antrenamentul de ${day}${effort}:\n\n${item.text}`,
            [[{ text: 'Răspunde', callback_data: `tn:${item.id}` }]])));
          continue;
        }
        const sent = item.recipient !== null && await ports.send(Number(item.recipient),
          `${item.reply_by} ți-a răspuns la nota de după antrenamentul de ${day}:\n\n${item.reply}`).then(reply => reply.ok, () => false);
        if (!sent) await ports.alert(`Răspunsul pentru ${item.name} poate n-a ajuns pe Telegram. Rămâne în contul de pe site.`);
      }
    } catch (error) {
      botFailure('training_feedback.deliver', 'supabase', started, error);
    } finally {
      delivering = false;
    }
  }

  async function saveText(from: { id: number; first_name?: string }, target: Waiting, text: string): Promise<void> {
    if (target.kind === 'note') {
      const { status } = await ports.answer(from.id, target.id, null, text);
      done(from.id, target);
      if (status !== 'saved') { await say(from.id, REFUSED[status]); return; }
      await say(from.id, 'Am trimis nota organizatorilor. Răspunsul îl primești aici.',
        [[{ text: 'Mai scriu ceva', callback_data: `tf:n:${target.id}` }]]);
    } else {
      const { status, name, reply_by } = await ports.reply(target.id, from.first_name ?? 'Un organizator', text);
      done(from.id, target);
      await say(from.id, status === 'saved' ? `Am salvat răspunsul pentru ${name}. Pleacă acum pe Telegram și rămâne în contul de pe site.`
        : status === 'answered' ? `${reply_by} a răspuns între timp. Răspunsul tău nu a plecat; îl poți schimba pe al lui din admin.`
        : 'Nota nu mai există.');
      if (status !== 'saved') return;
    }
    void deliver();
  }

  return {
    deliver,
    /** Another private button was tapped: the next message is no longer ours. */
    close: (chat: number) => { waiting.delete(chat); },

    async ask(group: string | undefined): Promise<void> {
      if (!group || !/^-\d+$/.test(group)) return;
      const started = performance.now();
      try {
        const question = await ports.claimQuestion();
        if (!question) return;
        const url = await ports.link(question.session).catch(() => undefined);
        const button = (effort: number) => ({ text: EFFORTS[effort - 1], callback_data: `tf:${effort}:${question.session}` });
        const reply = await ports.send(group, [
          `Cum a fost antrenamentul de ${dayLabel(question.date)}?`,
          '', 'Organizatorii văd cine și ce a răspuns. Grupul nu vede.',
        ].join('\n'), [
          [button(1), button(2)], [button(3), button(4)],
          ...(url ? [[{ text: 'Scrie-i antrenorului', url }]] : []),
        ], true);
        if (!reply.ok) throw reply;
      } catch (error) {
        botFailure('training_feedback.ask', 'telegram', started, error);
      }
    },

    /** Answers false when the message is not a note or a reply. */
    async text(from: { id: number; first_name?: string }, text: string): Promise<boolean> {
      const session = new RegExp(`^/start(?:@\\w+)?\\s+nota_(${UUID})$`).exec(text)?.[1];
      if (session) { await openNote(from.id, session); return true; }
      const target = waiting.get(from.id);
      if (!target) return false;
      if (text.startsWith('/')) { waiting.delete(from.id); return false; }
      if (target.expires <= now()) {
        waiting.delete(from.id);
        await say(from.id, 'Au trecut 15 minute, așa că mesajul nu a plecat. Apasă din nou butonul și trimite-l.');
      } else if (!text) await say(from.id, 'Pot trimite doar text. Scrie mesajul aici.', CANCEL);
      else if (text.length > MAX_TEXT) await say(from.id, `Mesajul are ${text.length} de caractere. Scrie cel mult ${MAX_TEXT}.`, CANCEL);
      else await saveText(from, target, text);
      return true;
    },

    async callback(cb: Callback): Promise<void> {
      const data = cb.data ?? '';
      const chat = cb.from.id;
      const inPrivate = cb.message?.chat.id === chat;
      const rating = new RegExp(`^tf:([1-4]):(${UUID})$`).exec(data);
      if (rating) {
        const effort = Number(rating[1]);
        const { status } = await ports.answer(chat, rating[2], effort, null);
        await toast(cb.id, status === 'saved' ? `Notat: ${EFFORTS[effort - 1]}. Văd doar organizatorii.` : REFUSED[status]);
        return;
      }
      const session = new RegExp(`^tf:n:(${UUID})$`).exec(data)?.[1];
      const note = new RegExp(`^tn:(${UUID})$`).exec(data)?.[1];
      if (inPrivate && session) {
        await toast(cb.id);
        await openNote(chat, session);
      } else if (inPrivate && note && ports.organizers().includes(chat)) {
        const { status, name, reply_by } = await ports.reply(note, '', null);
        await toast(cb.id, status === 'answered' ? `${reply_by} a răspuns deja.` : status === 'missing' ? 'Nota nu mai există.' : undefined);
        if (status !== 'open') return;
        await waitFor(chat, 'reply', note);
        await say(chat, `Scrie răspunsul pentru ${name}. Îl primește în privat, cu numele tău. Îți confirm când l-am salvat.`, CANCEL);
      } else {
        const cancelled = inPrivate && data === 'tf:no' && waiting.delete(chat);
        await toast(cb.id, cancelled ? 'Am renunțat.' : undefined);
      }
    },
  };
}

export const trainingFeedback = createTrainingFeedback();
