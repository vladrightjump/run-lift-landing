// /prezenta: an organizer marks, from the private chat, who actually came.
//
// The card shows the latest training that already started (or an earlier one,
// with ◀), with a button per member. A tap flips the member between "came" and
// "didn't come"; the change is saved at once, exactly like the manual change
// in the admin (`admin_sala_set_prezenta`): the same `attendance` row the poll
// writes, plus an `attendance_log` line with source `manual` and the
// organizer's Telegram id. So /eu, the milestones and the admin all count the
// corrected list.
//
// The card's state (which training, which members) stays in memory for 30
// minutes; after a deploy the organizer just opens /prezenta again.

import { randomUUID } from 'node:crypto';
import type { CallbackIn, TextIn } from './control.js';
import { organizerIds } from './lib/organizers.js';
import { dayLabel, esc } from './lib/poll-text.js';
import { createAdminClient } from './lib/supabase.js';
import { answerCallbackQuery, editMessageText, sendMessage, type InlineKeyboard } from './lib/telegram.js';
import { todayInTz } from './lib/tz.js';


export interface CardSession { id: string; session_date: string; starts_at: string; location: string }
export interface CardMember { id: string; full_name: string }

export interface AttendancePorts {
  organizers: number[];
  now(): number;
  today: string;
  /** Held trainings up to today, newest first. */
  sessions(today: string): Promise<CardSession[]>;
  /** Active members, plus anyone with a row on this training. */
  members(sessionId: string): Promise<CardMember[]>;
  /** member id → response on this training. */
  responses(sessionId: string): Promise<Map<string, 'yes' | 'no'>>;
  set(sessionId: string, memberId: string, response: 'yes' | 'no', organizer: number): Promise<void>;
  send(chatId: number, html: string, keyboard: InlineKeyboard): Promise<void>;
  edit(chatId: number, messageId: number, html: string, keyboard: InlineKeyboard): Promise<void>;
  answer(id: string, text?: string): Promise<void>;
}

interface Card { owner: number; expires: number; sessions: CardSession[]; index: number; members: CardMember[] }

const TTL = 30 * 60_000;
const short = (name: string) => {
  const parts = name.trim().split(/\s+/);
  return parts.length > 1 ? `${parts[0]} ${parts.at(-1)![0]}.` : parts[0] ?? '?';
};

export function cardText(session: CardSession, members: CardMember[], responses: Map<string, 'yes' | 'no'>): string {
  const came = members.filter((m) => responses.get(m.id) === 'yes').length;
  return [
    `✅ <b>Cine a venit</b> · ${esc(dayLabel(session.session_date))}, ${esc(session.starts_at.slice(0, 5))}`,
    `📍 ${esc(session.location)}`,
    '',
    `Au venit: <b>${came}</b>`,
    'Apasă pe un nume ca să schimbi: ✅ a venit · ▫️ n-a venit. Se salvează pe loc.',
  ].join('\n');
}

export function cardKeyboard(key: string, card: Card, responses: Map<string, 'yes' | 'no'>): InlineKeyboard {
  const rows: InlineKeyboard = [];
  card.members.forEach((m, i) => {
    const button = { text: (responses.get(m.id) === 'yes' ? '✅ ' : '▫️ ') + short(m.full_name), callback_data: `pz:${key}:${i}` };
    if (i % 2 === 0) rows.push([button]); else rows.at(-1)!.push(button);
  });
  const nav = [];
  if (card.index < card.sessions.length - 1) nav.push({ text: '◀ Anterior', callback_data: `pz:${key}:prev` });
  if (card.index > 0) nav.push({ text: 'Următor ▶', callback_data: `pz:${key}:next` });
  nav.push({ text: 'Gata', callback_data: `pz:${key}:done` });
  rows.push(nav);
  return rows;
}

export class AttendanceControl {
  private cards = new Map<string, Card>();

  private put(card: Card, now: number): string {
    for (const [k, c] of this.cards) if (c.expires <= now || c.owner === card.owner) this.cards.delete(k);
    const key = randomUUID().slice(0, 12);
    this.cards.set(key, card);
    return key;
  }

  async text(input: TextIn, ports: AttendancePorts): Promise<boolean> {
    if (!/^\/prezenta(?:@\w+)?$/i.test(input.text.trim())) return false;
    if (input.chatType !== 'private' || input.chatId !== input.fromId || !ports.organizers.includes(input.fromId)) return true;
    const sessions = await ports.sessions(ports.today);
    if (!sessions.length) {
      await ports.send(input.chatId, 'Nu găsesc niciun antrenament care să fi avut loc.', []);
      return true;
    }
    const members = await ports.members(sessions[0].id);
    const card: Card = { owner: input.fromId, expires: ports.now() + TTL, sessions, index: 0, members };
    const key = this.put(card, ports.now());
    const responses = await ports.responses(sessions[0].id);
    await ports.send(input.chatId, cardText(sessions[0], members, responses), cardKeyboard(key, card, responses));
    return true;
  }

  async callback(input: CallbackIn, ports: AttendancePorts): Promise<void> {
    if (input.chatType !== 'private' || input.chatId !== input.fromId || !ports.organizers.includes(input.fromId)) {
      await ports.answer(input.id);
      return;
    }
    const [, key, action] = input.data.split(':');
    const card = this.cards.get(key);
    if (!card || card.owner !== input.fromId || card.expires <= ports.now()) {
      await ports.answer(input.id, 'Cardul a expirat. Scrie din nou /prezenta.');
      return;
    }
    card.expires = ports.now() + TTL;
    if (action === 'done') {
      this.cards.delete(key);
      const session = card.sessions[card.index];
      const responses = await ports.responses(session.id);
      await ports.answer(input.id, 'Salvat');
      if (input.messageId != null) {
        await ports.edit(input.chatId, input.messageId, cardText(session, card.members, responses).split('\n').slice(0, 4).join('\n') + '\n\nSalvat ✅', []);
      }
      return;
    }
    if (action === 'prev' || action === 'next') {
      const index = card.index + (action === 'prev' ? 1 : -1);
      if (index < 0 || index >= card.sessions.length) { await ports.answer(input.id); return; }
      card.index = index;
      card.members = await ports.members(card.sessions[index].id);
      await ports.answer(input.id);
    } else {
      const member = /^\d+$/.test(action ?? '') ? card.members[Number(action)] : undefined;
      if (!member) { await ports.answer(input.id); return; }
      const session = card.sessions[card.index];
      const current = await ports.responses(session.id);
      const next = current.get(member.id) === 'yes' ? 'no' : 'yes';
      await ports.set(session.id, member.id, next, input.fromId);
      await ports.answer(input.id, `${short(member.full_name)}: ${next === 'yes' ? 'a venit' : 'n-a venit'}`);
    }
    const session = card.sessions[card.index];
    const responses = await ports.responses(session.id);
    if (input.messageId != null) {
      await ports.edit(input.chatId, input.messageId, cardText(session, card.members, responses), cardKeyboard(key, card, responses));
    }
  }
}

export const attendanceControl = new AttendanceControl();

export const attendancePorts = (): AttendancePorts => {
  const db = createAdminClient();
  return {
    organizers: organizerIds(),
    now: Date.now,
    today: todayInTz(),
    async sessions(today) {
      const { data, error } = await db.from('training_sessions')
        .select('id, session_date, starts_at, location').neq('status', 'cancelled').lte('session_date', today)
        .order('session_date', { ascending: false }).limit(10);
      if (error) throw error;
      return (data ?? []) as CardSession[];
    },
    async members(sessionId) {
      const [active, rows] = await Promise.all([
        db.from('members').select('id, full_name').eq('status', 'active'),
        db.from('attendance').select('member_id, members(id, full_name)').eq('session_id', sessionId),
      ]);
      if (active.error) throw active.error;
      if (rows.error) throw rows.error;
      const all = new Map<string, CardMember>();
      for (const m of (active.data ?? []) as CardMember[]) all.set(m.id, m);
      for (const r of (rows.data ?? []) as unknown as { members: CardMember | null }[]) if (r.members) all.set(r.members.id, r.members);
      return [...all.values()].sort((a, b) => a.full_name.localeCompare(b.full_name, 'ro'));
    },
    async responses(sessionId) {
      const { data, error } = await db.from('attendance').select('member_id, response').eq('session_id', sessionId);
      if (error) throw error;
      return new Map((data ?? []).map((r: { member_id: string; response: 'yes' | 'no' }) => [r.member_id, r.response]));
    },
    async set(sessionId, memberId, response, organizer) {
      let first = false;
      if (response === 'yes') {
        const { count, error } = await db.from('attendance').select('id', { count: 'exact', head: true })
          .eq('member_id', memberId).eq('response', 'yes').neq('session_id', sessionId);
        if (error) throw error;
        first = (count ?? 0) === 0;
      }
      const saved = await db.from('attendance').upsert({
        session_id: sessionId, member_id: memberId, response,
        is_first_training: first, responded_at: new Date().toISOString(),
      }, { onConflict: 'session_id,member_id' });
      if (saved.error) throw saved.error;
      const logged = await db.from('attendance_log').insert({
        session_id: sessionId, member_id: memberId, telegram_user_id: organizer, response, source: 'manual',
      });
      if (logged.error) throw logged.error;
    },
    async send(chatId, html, keyboard) {
      const r = await sendMessage(chatId, html, { parse_mode: 'HTML', reply_markup: { inline_keyboard: keyboard } });
      if (!r.ok) throw Object.assign(new Error('Attendance card rejected'), { error_code: r.error_code });
    },
    async edit(chatId, messageId, html, keyboard) {
      await editMessageText(chatId, messageId, html, { parse_mode: 'HTML', reply_markup: { inline_keyboard: keyboard } });
    },
    async answer(id, text) { await answerCallbackQuery(id, text); },
  };
};
