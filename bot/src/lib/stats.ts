// Pure attendance statistics for /eu, the milestone shout-outs and the monthly
// recap. No Supabase, no Telegram: everything is computed from two lists the
// caller reads (trainings held and "Vin" rows), so it is unit-tested directly.
//
// "Came" means a "yes" row on a training that was not cancelled and whose date
// is not in the future. The organizers can correct a row with /prezenta, so
// this is the same number the admin shows.

import { esc } from './poll-text.js';

export interface HeldSession { id: string; session_date: string }
export interface YesRow { session_id: string; member_id: string }
/** One "came" record, already joined with its training's date. */
export interface Visit { member_id: string; session_date: string }

export const MILESTONES = [10, 25, 50, 75, 100, 150, 200, 250, 300, 400, 500] as const;

const MONTHS = ['ianuarie', 'februarie', 'martie', 'aprilie', 'mai', 'iunie', 'iulie',
  'august', 'septembrie', 'octombrie', 'noiembrie', 'decembrie'];
const MONTHS_SHORT = ['ian', 'feb', 'mar', 'apr', 'mai', 'iun', 'iul', 'aug', 'sep', 'oct', 'nov', 'dec'];

export const monthOf = (iso: string) => iso.slice(0, 7);
export const monthName = (ym: string) => MONTHS[Number(ym.slice(5, 7)) - 1] + ' ' + ym.slice(0, 4);
export const shortDate = (iso: string) => Number(iso.slice(8, 10)) + ' ' + MONTHS_SHORT[Number(iso.slice(5, 7)) - 1];
export function previousMonth(ym: string): string {
  const y = Number(ym.slice(0, 4));
  const m = Number(ym.slice(5, 7));
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
}

/** Joins the "yes" rows with the held trainings; rows of other trainings drop out. */
export function visits(sessions: HeldSession[], rows: YesRow[]): Visit[] {
  const dates = new Map(sessions.map((s) => [s.id, s.session_date]));
  const seen = new Set<string>();
  const out: Visit[] = [];
  for (const r of rows) {
    const date = dates.get(r.session_id);
    const key = r.session_id + '|' + r.member_id;
    if (!date || seen.has(key)) continue;
    seen.add(key);
    out.push({ member_id: r.member_id, session_date: date });
  }
  return out;
}

/** Monday of the ISO week, `YYYY-MM-DD`. Dates are calendar days, read as UTC. */
export function weekStart(iso: string): string {
  const d = new Date(iso + 'T00:00:00Z');
  const back = (d.getUTCDay() + 6) % 7;
  return new Date(d.getTime() - back * 86_400_000).toISOString().slice(0, 10);
}

const addDays = (iso: string, n: number) =>
  new Date(new Date(iso + 'T00:00:00Z').getTime() + n * 86_400_000).toISOString().slice(0, 10);

/**
 * Weeks in a row with at least one training. A week without any training held
 * (holiday, everything cancelled) neither breaks nor extends a streak. The
 * current streak stays alive through this week while it has no visit yet.
 */
export function weekStreaks(mine: string[], held: string[], today: string): { current: number; best: number } {
  const heldWeeks = [...new Set(held.filter((d) => d <= today).map(weekStart))].sort();
  const myWeeks = new Set(mine.map(weekStart));
  let best = 0;
  let run = 0;
  for (const w of heldWeeks) {
    if (myWeeks.has(w)) { run += 1; best = Math.max(best, run); } else run = 0;
  }
  const thisWeek = weekStart(today);
  // The last held week is this one and nothing yet: look at the streak before it.
  let current = run;
  if (current === 0 && heldWeeks.at(-1) === thisWeek) {
    run = 0;
    for (const w of heldWeeks.slice(0, -1)) run = myWeeks.has(w) ? run + 1 : 0;
    current = run;
  }
  return { current, best };
}

export interface MemberStats {
  total: number;
  monthCount: number;
  monthHeld: number;
  first: string | null;
  streak: number;
  bestStreak: number;
  /** 1-based, ties share a place. `null` when the member has no visit yet. */
  rank: number | null;
  ranked: number;
  next: number | null;
}

export function memberStats(all: Visit[], held: HeldSession[], memberId: string, today: string): MemberStats {
  const mine = all.filter((v) => v.member_id === memberId).map((v) => v.session_date).sort();
  const month = monthOf(today);
  const counts = new Map<string, number>();
  for (const v of all) counts.set(v.member_id, (counts.get(v.member_id) ?? 0) + 1);
  const total = mine.length;
  const higher = [...counts.values()].filter((n) => n > total).length;
  const { current, best } = weekStreaks(mine, held.map((s) => s.session_date), today);
  return {
    total,
    monthCount: mine.filter((d) => monthOf(d) === month).length,
    monthHeld: held.filter((s) => monthOf(s.session_date) === month && s.session_date <= today).length,
    first: mine[0] ?? null,
    streak: current,
    bestStreak: best,
    rank: total > 0 ? higher + 1 : null,
    ranked: counts.size,
    next: MILESTONES.find((m) => m > total) ?? null,
  };
}

const trainings = (n: number) => (n === 1 ? '1 antrenament' : `${n} antrenamente`);
const weeks = (n: number) => (n === 1 ? '1 săptămână' : `${n} săptămâni`);

export function myStatsText(name: string, s: MemberStats): string {
  if (s.total === 0) {
    return `📊 <b>${esc(name)}</b>, încă n-ai niciun antrenament numărat.\n` +
      'Apasă „Vin” în sondajul din grup și ne vedem în parc! Numărăm antrenamentele la care ai confirmat.';
  }
  const lines = [
    `📊 <b>Statisticile tale, ${esc(name)}</b>`,
    '',
    `Luna asta: <b>${s.monthCount}</b> din ${s.monthHeld}`,
    `Total: <b>${trainings(s.total)}</b>, din ${shortDate(s.first!)} ${s.first!.slice(0, 4)}`,
    s.streak > 0
      ? `Seria: <b>${weeks(s.streak)}</b> la rând` + (s.bestStreak > s.streak ? ` (record: ${s.bestStreak})` : ' 🔥')
      : `Seria: începe una nouă săptămâna asta (record: ${weeks(s.bestStreak)})`,
    `Locul <b>${s.rank}</b> din ${s.ranked} după numărul de antrenamente`,
  ];
  if (s.next) lines.push('', `Următorul prag: ${s.next} (mai ai ${s.next - s.total})`);
  lines.push('', '<i>Numărăm antrenamentele la care ai apăsat „Vin” și care au avut loc.</i>');
  return lines.join('\n');
}

export interface Milestone { member_id: string; count: number; session_date: string }

/**
 * The milestones reached on the given trainings: a member whose running count,
 * at that training, is exactly a milestone. Running counts go in date order, so
 * a later correction of an old training does not re-announce anything that the
 * claim key (member + count) has already covered.
 */
export function milestonesOn(all: Visit[], dates: string[]): Milestone[] {
  const wanted = new Set(dates);
  const byMember = new Map<string, string[]>();
  for (const v of all) {
    const list = byMember.get(v.member_id) ?? [];
    list.push(v.session_date);
    byMember.set(v.member_id, list);
  }
  const out: Milestone[] = [];
  for (const [member_id, list] of byMember) {
    list.sort();
    list.forEach((date, i) => {
      const count = i + 1;
      if (wanted.has(date) && (MILESTONES as readonly number[]).includes(count)) out.push({ member_id, count, session_date: date });
    });
  }
  return out.sort((a, b) => b.count - a.count || a.member_id.localeCompare(b.member_id));
}

export function milestoneText(items: { name: string; count: number }[]): string {
  const lines = items.map((i) => `🏅 <b>${esc(i.name)}</b> — ${trainings(i.count)}!`);
  return ['🎉 <b>Praguri atinse în grup</b>', '', ...lines, '', 'Felicitări și ne vedem la următorul! 💪'].join('\n');
}

export interface MonthRecap {
  month: string;
  trainings: number;
  visits: number;
  people: number;
  average: number;
  record: { date: string; count: number } | null;
  newPeople: number;
  milestones: number;
  previous: { people: number; average: number } | null;
}

export function monthRecap(all: Visit[], held: HeldSession[], month: string): MonthRecap {
  const summarize = (ym: string) => {
    const sessions = held.filter((s) => monthOf(s.session_date) === ym);
    const inMonth = all.filter((v) => monthOf(v.session_date) === ym);
    return {
      sessions,
      inMonth,
      people: new Set(inMonth.map((v) => v.member_id)).size,
      average: sessions.length ? Math.round((inMonth.length / sessions.length) * 10) / 10 : 0,
    };
  };
  const now = summarize(month);
  const before = summarize(previousMonth(month));
  const perDate = new Map<string, number>();
  for (const v of now.inMonth) perDate.set(v.session_date, (perDate.get(v.session_date) ?? 0) + 1);
  let record: MonthRecap['record'] = null;
  for (const [date, count] of [...perDate].sort()) if (!record || count > record.count) record = { date, count };
  const firstSeen = new Map<string, string>();
  for (const v of all) {
    const f = firstSeen.get(v.member_id);
    if (!f || v.session_date < f) firstSeen.set(v.member_id, v.session_date);
  }
  return {
    month,
    trainings: now.sessions.length,
    visits: now.inMonth.length,
    people: now.people,
    average: now.average,
    record,
    newPeople: [...firstSeen.values()].filter((d) => monthOf(d) === month).length,
    milestones: milestonesOn(all, now.sessions.map((s) => s.session_date)).length,
    previous: before.sessions.length ? { people: before.people, average: before.average } : null,
  };
}

export function recapText(r: MonthRecap): string {
  const delta = (now: number, then: number) => {
    const d = Math.round((now - then) * 10) / 10;
    return d === 0 ? ' (la fel ca luna trecută)' : ` (${d > 0 ? '+' : '−'}${Math.abs(d)} față de luna trecută)`;
  };
  const lines = [
    `📅 <b>Luna ${monthName(r.month)} în grup</b>`,
    '',
    `🏃 ${trainings(r.trainings)} în parc`,
    `👥 ${r.people} oameni diferiți` + (r.previous ? delta(r.people, r.previous.people) : ''),
    `📈 ${String(r.average).replace('.', ',')} oameni în medie la un antrenament` +
      (r.previous ? delta(r.average, r.previous.average).replace('.', ',') : ''),
  ];
  if (r.record) lines.push(`🏆 Cel mai plin antrenament: ${shortDate(r.record.date)}, cu ${r.record.count} oameni`);
  if (r.newPeople) lines.push(`👋 ${r.newPeople === 1 ? '1 om nou' : r.newPeople + ' oameni noi'} au venit prima dată`);
  if (r.milestones) lines.push(`🏅 ${r.milestones === 1 ? '1 prag atins' : r.milestones + ' praguri atinse'} (10, 25, 50… antrenamente)`);
  lines.push('', 'Mulțumim că veniți! Statisticile tale personale: scrie-mi /eu în privat.');
  return lines.join('\n');
}
