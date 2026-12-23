// The event in the training group: one post for each edition that opens for
// registration, with "Vin" and "Nu pot". "Vin" opens the private chat, where the
// person gets a personal link to the registration form (account-entry.ts). An
// answer never takes a place: only the form does. The post is claimed in the
// database before it is sent, so a restart cannot repeat it.
import { memberFormDeepLink } from './lib/feedback-invitation.js';
import { botFailure } from './lib/log.js';
import { alertAdmins } from './lib/notify.js';
import { esc } from './lib/poll-text.js';
import { createAdminClient } from './lib/supabase.js';
import {
  answerCallbackQuery, editMessageText, getMe, isUnchangedEdit, openFromCallback, sendMessage, type InlineKeyboard,
} from './lib/telegram.js';
import { GYM_TZ } from './lib/tz.js';
import type { TgUpdate } from './webhook.js';

export interface EventState {
  edition: number; name: string | null; starts_at: string; place: string | null;
  open: boolean; taken: number; total: number | null; waitlist_open: boolean; going: string[];
  chat_id: string | null; message_id: number | null;
}
type Answer = { status: 'closed' } | { status: 'saved'; registered: boolean };
type Reply = { ok: boolean; error_code?: number; description?: string };

export interface EventPostPorts {
  claim(group: string): Promise<(EventState & { attempts: number }) | null>;
  finish(edition: number, outcome: 'sent' | 'failed' | 'unconfirmed', messageId?: number): Promise<void>;
  state(): Promise<EventState | null>;
  save(edition: number, telegramId: number, name: string, response: 'yes' | 'no'): Promise<Answer>;
  post(group: string, html: string, keyboard: InlineKeyboard): Promise<Reply & { result?: { message_id: number } }>;
  edit(chat: string, messageId: number, html: string, keyboard: InlineKeyboard): Promise<Reply>;
  toast(id: string, text: string): Promise<unknown>;
  open(id: string, url: string): Promise<Reply>;
  botUrl(): Promise<string | undefined>;
  alert(text: string): Promise<unknown>;
}

const dayFormat = new Intl.DateTimeFormat('ro-RO', { timeZone: GYM_TZ, weekday: 'long', day: 'numeric', month: 'long' });
const timeFormat = new Intl.DateTimeFormat('ro-RO', { timeZone: GYM_TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

export function eventPost(event: EventState): { html: string; keyboard: InlineKeyboard } {
  const start = new Date(event.starts_at);
  const day = dayFormat.format(start);
  const full = event.total !== null && event.taken >= event.total;
  const places = !full ? 'Locul e al tău după ce trimiți formularul.'
    : event.waitlist_open ? 'Locurile s-au ocupat, dar te poți pune pe lista de așteptare.'
    : 'Locurile și lista de așteptare s-au ocupat; un loc eliberat apare aici.';
  const lines = [
    `🏁 <b>${esc(event.name ?? 'Run + Lift')} · Ediția ${event.edition}</b>`,
    `📅 ${day[0].toUpperCase()}${day.slice(1)}, ${timeFormat.format(start)}`,
    ...(event.place ? [`📍 ${esc(event.place)}`] : []),
    ...(event.total === null ? [] : [`👥 Locuri ocupate: ${Math.min(event.taken, event.total)} din ${event.total}`]),
    '',
    event.open
      ? `Vii? Apasă „Vin” și îți trimit în privat linkul de înscriere. ${places}`
      : 'Înscrierile s-au închis.',
    ...(event.going.length ? ['', `Din grup vor să vină: ${event.going.map(esc).join(', ')}`] : []),
  ];
  return {
    html: lines.join('\n'),
    keyboard: event.open ? [[
      { text: '✅ Vin', callback_data: `ev:yes:${event.edition}` },
      { text: '❌ Nu pot', callback_data: `ev:no:${event.edition}` },
    ]] : [],
  };
}

const missingFunction = (error: { code?: string } | null) => !!error && ['PGRST202', '42883'].includes(error.code ?? '');

async function rpc<T>(name: string, args: Record<string, unknown> = {}): Promise<T | null> {
  const { data, error } = await createAdminClient().schema('runlift').rpc(name, args).abortSignal(AbortSignal.timeout(5000));
  // Until the migration is applied there is simply no event to post.
  if (missingFunction(error)) return null;
  if (error) throw error;
  return data as T | null;
}

let startUrl: string | undefined;
const livePorts: EventPostPorts = {
  claim: (group) => rpc('claim_event_post', { p_chat: group }),
  finish: async (edition, outcome, messageId) => {
    await rpc('finish_event_post', { p_edition: edition, p_outcome: outcome, p_message_id: messageId ?? null });
  },
  state: () => rpc('event_group_state'),
  save: async (edition, telegramId, name, response) => await rpc<Answer>('event_group_answer', {
    p_edition: edition, p_telegram_id: telegramId, p_name: name, p_response: response,
  }) ?? { status: 'closed' },
  post: (group, html, keyboard) => sendMessage(group, html, { parse_mode: 'HTML', reply_markup: { inline_keyboard: keyboard } }),
  edit: (chat, messageId, html, keyboard) => editMessageText(chat, messageId, html, { parse_mode: 'HTML', reply_markup: { inline_keyboard: keyboard } }),
  toast: answerCallbackQuery,
  open: openFromCallback,
  botUrl: async () => startUrl ??= memberFormDeepLink(await getMe(), 'eveniment'),
  alert: alertAdmins,
};

export function createEventPost(ports: EventPostPorts = livePorts) {
  let shown: string | undefined;
  let refreshing: Promise<void> | undefined;
  let again = false;

  async function redraw(): Promise<void> {
    const event = await ports.state();
    if (!event?.chat_id || !event.message_id) return;
    const { html, keyboard } = eventPost(event);
    const body = `${event.message_id}\n${keyboard.length}\n${html}`;
    if (body === shown) return;
    const started = performance.now();
    const reply = await ports.edit(event.chat_id, event.message_id, html, keyboard);
    if (!reply.ok && !isUnchangedEdit(reply)) {
      botFailure('event.edit', 'telegram', started, reply);
      // Too many requests passes. Any other refusal (a deleted post) would repeat every minute.
      if (reply.error_code === 429) return;
    }
    shown = body;
  }

  /** One edit at a time, so an older list never lands over a newer one. */
  function refresh(): Promise<void> {
    if (refreshing) { again = true; return refreshing; }
    const started = performance.now();
    refreshing = (async () => {
      do { again = false; await redraw(); } while (again);
    })().catch((error) => botFailure('event.refresh', 'bot', started, error)).finally(() => { refreshing = undefined; });
    return refreshing;
  }

  async function publish(group: string): Promise<boolean> {
    const event = await ports.claim(group);
    if (!event) return false;
    const { html, keyboard } = eventPost(event);
    const started = performance.now();
    try {
      const reply = await ports.post(group, html, keyboard);
      if (reply.ok && reply.result) {
        const { message_id } = reply.result;
        const record = () => ports.finish(event.edition, 'sent', message_id);
        // Without the message id the post could never be updated or closed.
        await record().catch(record);
        return true;
      }
      botFailure('event.post', 'telegram', started, reply);
      await ports.finish(event.edition, 'failed');
      if (event.attempts === 1) await ports.alert(`⚠️ Telegram a refuzat postarea despre Ediția ${event.edition}. Verifică drepturile botului în grup; reîncerc la 15 minute.`);
    } catch (error) {
      botFailure('event.post', 'telegram', started, error, 'unconfirmed');
      await ports.finish(event.edition, 'unconfirmed').catch(() => {});
      await ports.alert(`⚠️ Postarea despre Ediția ${event.edition} nu e confirmată. Verifică grupul: dacă lipsește, trimite tu linkul de înscriere. Nu o repet singur.`);
    }
    return true;
  }

  return {
    /** Every minute: posts an edition that just opened, otherwise keeps the post current. */
    async tick(group: string | undefined, hhmm: string): Promise<void> {
      if (!group) return;
      const started = performance.now();
      try {
        if (hhmm >= '09:00' && hhmm < '21:00' && await publish(group)) return;
      } catch (error) {
        botFailure('event.claim', 'supabase', started, error, 'retry');
        return;
      }
      await refresh();
    },
    async callback(cb: NonNullable<TgUpdate['callback_query']>): Promise<void> {
      const tapped = /^ev:(yes|no):(\d{1,4})$/.exec(cb.data ?? '');
      if (!tapped || String(cb.message?.chat.id) !== process.env.TELEGRAM_GROUP_CHAT_ID) { await ports.toast(cb.id, ''); return; }
      const response = tapped[1] as 'yes' | 'no';
      const started = performance.now();
      let answer: Answer;
      try {
        answer = await ports.save(Number(tapped[2]), cb.from.id, cb.from.first_name || 'Un membru', response);
      } catch (error) {
        botFailure('event.answer', 'supabase', started, error);
        await ports.toast(cb.id, 'Nu am putut nota răspunsul. Apasă din nou.');
        return;
      }
      if (answer.status === 'closed') await ports.toast(cb.id, 'Înscrierile la acest eveniment s-au închis.');
      else if (answer.registered) {
        await ports.toast(cb.id, response === 'yes' ? 'Ai trimis deja formularul. Ne vedem acolo!'
          : 'Notat ❌ Formularul tău rămâne valabil. Ca să eliberezi locul, scrie-i unui organizator.');
      } else if (response === 'no') await ports.toast(cb.id, 'Notat ❌');
      else {
        const url = await ports.botUrl().catch(() => undefined);
        const opened = url ? await ports.open(cb.id, url) : undefined;
        if (!opened?.ok) await ports.toast(cb.id, 'Scrie-mi /eveniment în privat și îți trimit linkul de înscriere.');
      }
      await refresh();
    },
  };
}

export const eventInGroup = createEventPost();
