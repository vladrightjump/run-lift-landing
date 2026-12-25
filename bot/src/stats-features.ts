// /eu and the monthly recap.
//
// The numbers are computed in `lib/stats.ts`; this file reads the data, claims
// the recap once and sends it. The claims live in
// `public.bot_announcements` (supabase-migration-bot-anunturi.sql). Until that
// migration is applied the recap is simply skipped: without a durable claim a
// restart could post it twice. /eu needs no migration.
//
// Personal milestones are not posted anywhere (Vlad, 25 Dec 2026): each member
// sees their own in their account on the site, and the organizers in the admin.

import { ACCOUNT_BUTTON } from './account-entry.js';
import { botFailure } from './lib/log.js';
import { createAdminClient } from './lib/supabase.js';
import { sendMessage, type InlineKeyboard } from './lib/telegram.js';
import {
  memberStats, monthRecap, myStatsText, previousMonth, recapText,
  visits, monthOf, type HeldSession, type Visit, type YesRow,
} from './lib/stats.js';

const PAGE = 1000;

type Page<T> = PromiseLike<{ data: T[] | null; error: unknown }>;

/** Reads every row of a query, a thousand at a time (the API's row cap). */
export async function readAll<T>(page: (from: number, to: number) => Page<T>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1);
    if (error) throw error;
    out.push(...(data ?? []));
    if (!data || data.length < PAGE) return out;
  }
}

export interface StatsData { held: HeldSession[]; all: Visit[] }

async function readStats(today: string): Promise<StatsData> {
  const db = createAdminClient();
  const held = await readAll<HeldSession>((from, to) => db.from('training_sessions')
    .select('id, session_date').neq('status', 'cancelled').lte('session_date', today)
    .order('session_date').order('id').range(from, to));
  const rows = await readAll<YesRow>((from, to) => db.from('attendance')
    .select('session_id, member_id').eq('response', 'yes').order('id').range(from, to));
  return { held, all: visits(held, rows) };
}

// ── /eu ────────────────────────────────────────────────────────────────────


export interface MyStatsPorts {
  member(telegramId: number): Promise<{ id: string; full_name: string } | null>;
  stats(): Promise<StatsData>;
  today: string;
  send(chatId: number, html: string, keyboard?: InlineKeyboard): Promise<unknown>;
}

export async function handleMyStats(chatId: number, fromId: number, fallbackName: string, ports: MyStatsPorts): Promise<void> {
  const member = await ports.member(fromId);
  if (!member) {
    await ports.send(chatId, 'Nu te găsesc printre membrii grupului de antrenament. Apasă „Vin” la un sondaj din grup și apoi încearcă din nou.');
    return;
  }
  const { held, all } = await ports.stats();
  const name = member.full_name.split(/\s+/)[0] || fallbackName;
  await ports.send(chatId, myStatsText(name, memberStats(all, held, member.id, ports.today)), [[ACCOUNT_BUTTON]]);
}

export const myStatsPorts = (today: string): MyStatsPorts => ({
  today,
  async member(telegramId) {
    const { data, error } = await createAdminClient().from('members')
      .select('id, full_name').eq('telegram_user_id', telegramId).maybeSingle();
    if (error) throw error;
    return data;
  },
  stats: () => readStats(today),
  send: (chatId, html, keyboard) => sendMessage(chatId, html, { parse_mode: 'HTML', ...(keyboard && { reply_markup: { inline_keyboard: keyboard } }) }),
});

// ── Group post: the monthly recap ──────────────────────────────────────────

type Claim = 'claimed' | 'taken' | 'unavailable';

export interface GroupPostPorts {
  group: string;
  today: string;
  stats(): Promise<StatsData>;
  /** Inserts the key; `taken` when it exists, `unavailable` when the table is missing. */
  claim(key: string): Promise<Claim>;
  finish(keys: string[], outcome: 'sent' | 'failed'): Promise<void>;
  post(html: string): Promise<boolean>;
}

/** On the 1st of the month: last month's recap, once. */
export async function runMonthlyRecap(ports: GroupPostPorts): Promise<boolean> {
  if (!ports.today.endsWith('-01')) return true;
  const month = previousMonth(monthOf(ports.today));
  const { held, all } = await ports.stats();
  const recap = monthRecap(all, held, month);
  if (recap.trainings === 0) return true;
  const key = `recap:${month}`;
  if (await ports.claim(key) !== 'claimed') return true;
  const ok = await ports.post(recapText(recap));
  await ports.finish([key], ok ? 'sent' : 'failed');
  return true;
}

const missingTable = (error: { code?: string; message?: string } | null) =>
  !!error && (error.code === '42P01' || error.code === 'PGRST205' || /bot_announcements/.test(error.message ?? '') && /exist|find/.test(error.message ?? ''));

const groupPostPorts = (group: string, today: string): GroupPostPorts => ({
  group,
  today,
  stats: () => readStats(today),
  async claim(key) {
    const { error } = await createAdminClient().from('bot_announcements').insert({ key, kind: 'monthly_recap' });
    if (!error) return 'claimed';
    if (error.code === '23505') return 'taken';
    if (missingTable(error)) return 'unavailable';
    throw error;
  },
  async finish(keys, outcome) {
    const { error } = await createAdminClient().from('bot_announcements').update({ outcome }).in('key', keys);
    if (error) throw error;
  },
  async post(html) {
    const started = performance.now();
    try {
      const r = await sendMessage(group, html, { parse_mode: 'HTML', link_preview_options: { is_disabled: true } });
      if (r.ok) return true;
      botFailure('stats.post', 'telegram', started, r, 'failed');
    } catch (error) {
      botFailure('stats.post', 'telegram', started, error, 'unconfirmed');
    }
    return false;
  },
});

/**
 * Once a day from 10:00: on the 1st, the monthly recap. A failed read retries
 * every 15 minutes the same day.
 */
export function createGroupPostScheduler({
  run = async (group: string, today: string) => { await runMonthlyRecap(groupPostPorts(group, today)); },
  now = () => Date.now(),
}: { run?: (group: string, today: string) => Promise<void>; now?: () => number } = {}) {
  let done: string | undefined;
  let retryAt = 0;
  let running = false;
  return async (group: string | undefined, today: string, hhmm: string): Promise<void> => {
    if (!group || hhmm < '10:00' || running || done === today || now() < retryAt) return;
    running = true;
    const started = performance.now();
    try {
      await run(group, today);
      done = today;
    } catch (error) {
      botFailure('stats.group_posts', 'supabase', started, error, 'retry');
      retryAt = now() + 15 * 60_000;
    } finally {
      running = false;
    }
  };
}
