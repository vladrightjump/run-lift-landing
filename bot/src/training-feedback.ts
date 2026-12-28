// After a training: a private question to the people the organizers chose.
// Nothing goes to the group. A tap saves how hard it was; "Scrie-i antrenorului"
// opens a message about that training (member-messages.ts).
import { withinDeadline } from './lib/deadline.js';
import { botFailure } from './lib/log.js';
import { dayLabel } from './lib/poll-text.js';
import { createAdminClient } from './lib/supabase.js';
import { answerCallbackQuery, sendMessage, type InlineKeyboard } from './lib/telegram.js';
import { memberMessages } from './member-messages.js';
import { EFFORTS } from './training-efforts.js';
import type { TgUpdate } from './webhook.js';

type AnswerStatus = 'saved' | 'closed' | 'not_member';

export interface TrainingFeedbackPorts {
  claimAsk(): Promise<{ session: string; date: string; telegram: string } | null>;
  answer(telegramId: number, session: string, effort: number): Promise<{ status: AnswerStatus }>;
  send(chat: number, text: string, keyboard: InlineKeyboard): Promise<{ ok: boolean }>;
  toast(id: string, text?: string): Promise<unknown>;
  /** The next private message is about this training. */
  write(chat: number, session: string): Promise<void>;
}

const UUID = '[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}';
const REFUSED: Record<Exclude<AnswerStatus, 'saved'>, string> = {
  closed: 'Pentru antrenamentul acesta nu se mai poate răspunde: au trecut două zile.',
  not_member: 'Nu te găsesc printre membrii grupului. Apasă „Vin” la un sondaj din grup, apoi încearcă din nou.',
};

async function rpc(name: string, args: Record<string, unknown> = {}) {
  const { data, error } = await withinDeadline(5000, signal =>
    createAdminClient().schema('runlift').rpc(name, args).abortSignal(signal));
  if (error) throw error;
  return data;
}

const livePorts: TrainingFeedbackPorts = {
  claimAsk: () => rpc('claim_training_ask') as ReturnType<TrainingFeedbackPorts['claimAsk']>,
  answer: (telegramId, session, effort) => rpc('telegram_training_answer', {
    p_telegram: telegramId, p_session: session, p_effort: effort, p_note: null,
  }) as ReturnType<TrainingFeedbackPorts['answer']>,
  send: (chat, text, keyboard) => sendMessage(chat, text, { reply_markup: { inline_keyboard: keyboard } }),
  toast: (id, text) => answerCallbackQuery(id, text),
  write: (chat, session) => memberMessages.open(chat, session),
};

type Callback = Pick<NonNullable<TgUpdate['callback_query']>, 'id' | 'from' | 'data' | 'message'>;

export function createTrainingFeedback(ports: TrainingFeedbackPorts = livePorts) {
  let asking = false;

  const say = async (chat: number, text: string, keyboard: InlineKeyboard) => {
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

  return {
    /** Asks everyone who waits for the question. A claimed question is never sent again; it stays in the account. */
    async ask(): Promise<void> {
      if (asking) return;
      asking = true;
      const started = performance.now();
      try {
        for (let i = 0; i < 25; i++) {
          const item = await ports.claimAsk();
          if (!item) return;
          const button = (effort: number) => ({ text: EFFORTS[effort - 1], callback_data: `tf:${effort}:${item.session}` });
          await say(Number(item.telegram), [
            `Cum a fost antrenamentul de ${dayLabel(item.date)}?`,
            '', 'Organizatorii văd răspunsul cu numele tău. Grupul nu îl vede.',
          ].join('\n'), [
            [button(1), button(2)], [button(3), button(4)],
            [{ text: 'Scrie-i antrenorului', callback_data: `tf:n:${item.session}` }],
          ]);
        }
      } catch (error) {
        botFailure('training_feedback.ask', 'supabase', started, error);
      } finally {
        asking = false;
      }
    },

    async callback(cb: Callback): Promise<void> {
      const data = cb.data ?? '';
      const rating = new RegExp(`^tf:([1-4]):(${UUID})$`).exec(data);
      if (rating) {
        const effort = Number(rating[1]);
        const { status } = await ports.answer(cb.from.id, rating[2], effort);
        await toast(cb.id, status === 'saved' ? `Notat: ${EFFORTS[effort - 1]}. Văd doar organizatorii.` : REFUSED[status]);
        return;
      }
      const session = new RegExp(`^tf:n:(${UUID})$`).exec(data)?.[1];
      await toast(cb.id);
      if (session && cb.message?.chat.id === cb.from.id) await ports.write(cb.from.id, session);
    },
  };
}

export const trainingFeedback = createTrainingFeedback();
