import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  memberStats, milestonesOn, milestoneText, monthRecap, myStatsText, previousMonth, recapText, visits, weekStart, weekStreaks,
  type HeldSession, type Visit,
} from '../src/lib/stats.js';
import { createGroupPostScheduler, readAll, runMilestones, runMonthlyRecap, handleMyStats, type GroupPostPorts } from '../src/stats-features.js';

const held = (dates: string[]): HeldSession[] => dates.map((d) => ({ id: 's' + d, session_date: d }));
const v = (member: string, dates: string[]): Visit[] => dates.map((d) => ({ member_id: member, session_date: d }));

test('visits joins rows with held trainings and drops duplicates and unknown trainings', () => {
  const sessions = held(['2026-12-01', '2026-12-03']);
  const out = visits(sessions, [
    { session_id: 's2026-12-01', member_id: 'a' },
    { session_id: 's2026-12-01', member_id: 'a' },
    { session_id: 'cancelled', member_id: 'a' },
    { session_id: 's2026-12-03', member_id: 'b' },
  ]);
  assert.deepEqual(out, [{ member_id: 'a', session_date: '2026-12-01' }, { member_id: 'b', session_date: '2026-12-03' }]);
});

test('weekStart is the Monday', () => {
  assert.equal(weekStart('2026-12-19'), '2026-12-14');
  assert.equal(weekStart('2026-12-14'), '2026-12-14');
  assert.equal(weekStart('2027-01-03'), '2026-12-28');
});

test('streaks skip weeks without trainings and survive an empty current week', () => {
  const heldDates = ['2026-11-03', '2026-11-10', /* no training the week of 17 */ '2026-11-24', '2026-12-01', '2026-12-08', '2026-12-15'];
  // Came every held week except 1 Dec.
  const mine = ['2026-11-03', '2026-11-10', '2026-11-24', '2026-12-08', '2026-12-15'];
  assert.deepEqual(weekStreaks(mine, heldDates, '2026-12-16'), { current: 2, best: 3 });
  // This week has a training (15th) the member missed; the streak until last week still counts.
  assert.deepEqual(weekStreaks(['2026-12-01', '2026-12-08'], heldDates, '2026-12-16'), { current: 2, best: 2 });
  // Missing a full past week breaks it.
  assert.deepEqual(weekStreaks(['2026-11-24'], heldDates, '2026-12-16'), { current: 0, best: 1 });
});

test('memberStats counts month, total, rank with ties and next milestone', () => {
  const sessions = held(['2026-11-25', '2026-12-02', '2026-12-09']);
  const all = [...v('a', ['2026-11-25', '2026-12-02', '2026-12-09']), ...v('b', ['2026-12-02', '2026-12-09']), ...v('c', ['2026-12-09', '2026-12-02'])];
  const s = memberStats(all, sessions, 'b', '2026-12-10');
  assert.equal(s.total, 2);
  assert.equal(s.monthCount, 2);
  assert.equal(s.monthHeld, 2);
  assert.equal(s.first, '2026-12-02');
  assert.equal(s.rank, 2);
  assert.equal(s.ranked, 3);
  assert.equal(s.next, 10);
  assert.equal(memberStats(all, sessions, 'zzz', '2026-12-10').rank, null);
});

test('myStatsText escapes the name and explains an empty history', () => {
  const sessions = held(['2026-12-02']);
  assert.match(myStatsText('<Ana>', memberStats([], sessions, 'x', '2026-12-10')), /&lt;Ana&gt;.*niciun antrenament/s);
  const text = myStatsText('Ana', memberStats(v('a', ['2026-12-02']), sessions, 'a', '2026-12-10'));
  assert.match(text, /Luna asta: <b>1<\/b> din 1/);
  assert.match(text, /Total: <b>1 antrenament<\/b>, din 2 dec 2026/);
  assert.match(text, /Locul <b>1<\/b> din 1/);
  assert.match(text, /mai ai 9/);
});

test('milestonesOn finds the exact training where a running count hits a milestone', () => {
  const dates = Array.from({ length: 12 }, (_, i) => `2026-10-${String(i + 1).padStart(2, '0')}`);
  const all = [...v('a', dates), ...v('b', dates.slice(0, 9))];
  assert.deepEqual(milestonesOn(all, ['2026-10-10']), [{ member_id: 'a', count: 10, session_date: '2026-10-10' }]);
  assert.deepEqual(milestonesOn(all, ['2026-10-11']), []);
  assert.match(milestoneText([{ name: 'A & B', count: 10 }]), /A &amp; B<\/b> — 10 antrenamente/);
});

test('monthRecap compares with the previous month and counts new people', () => {
  const sessions = held(['2026-10-07', '2026-11-04', '2026-11-11']);
  const all = [...v('a', ['2026-10-07', '2026-11-04', '2026-11-11']), ...v('b', ['2026-11-04']), ...v('c', ['2026-11-11'])];
  const r = monthRecap(all, sessions, '2026-11');
  assert.equal(r.trainings, 2);
  assert.equal(r.visits, 4);
  assert.equal(r.people, 3);
  assert.equal(r.average, 2);
  assert.deepEqual(r.record, { date: '2026-11-04', count: 2 });
  assert.equal(r.newPeople, 2);
  assert.deepEqual(r.previous, { people: 1, average: 1 });
  const text = recapText(r);
  assert.match(text, /Luna noiembrie 2026/);
  assert.match(text, /3 oameni diferiți \(\+2 față de luna trecută\)/);
  assert.match(text, /4 nov, cu 2 oameni/);
  assert.equal(previousMonth('2027-01'), '2026-12');
});

test('readAll pages until a short page', async () => {
  const calls: [number, number][] = [];
  const rows = await readAll<number>(async (from, to) => {
    calls.push([from, to]);
    return { data: from === 0 ? Array(1000).fill(1) : [2, 3], error: null };
  });
  assert.equal(rows.length, 1002);
  assert.deepEqual(calls, [[0, 999], [1000, 1999]]);
});

function ports(over: Partial<GroupPostPorts> = {}) {
  const claims = new Set<string>();
  const posts: string[] = [];
  const finished: [string[], string][] = [];
  const dates = Array.from({ length: 10 }, (_, i) => `2026-12-${String(i + 1).padStart(2, '0')}`);
  const p: GroupPostPorts = {
    group: '-1',
    today: '2026-12-11',
    stats: async () => ({ held: held(dates), all: v('a', dates) }),
    names: async (ids) => new Map(ids.map((id) => [id, 'Ana'])),
    claim: async (key) => (claims.has(key) ? 'taken' : (claims.add(key), 'claimed')),
    finish: async (keys, outcome) => { finished.push([keys, outcome]); },
    post: async (html) => { posts.push(html); return true; },
    ...over,
  };
  return { p, claims, posts, finished };
}

test('milestones post once, even when the job runs again', async () => {
  const f = ports();
  await runMilestones(f.p);
  await runMilestones(f.p);
  assert.equal(f.posts.length, 1);
  assert.match(f.posts[0], /Ana<\/b> — 10 antrenamente/);
  assert.deepEqual(f.finished, [[['milestone:a:10'], 'sent']]);
});

test('milestones are skipped while the claims table is missing', async () => {
  const f = ports({ claim: async () => 'unavailable' });
  await runMilestones(f.p);
  assert.equal(f.posts.length, 0);
});

test('the monthly recap goes only on the 1st, for the month before, once', async () => {
  const f = ports();
  await runMonthlyRecap(f.p);
  assert.equal(f.posts.length, 0);
  const g = ports({ today: '2027-01-01' });
  await runMonthlyRecap(g.p);
  await runMonthlyRecap(g.p);
  assert.equal(g.posts.length, 1);
  assert.match(g.posts[0], /decembrie 2026/);
  assert.ok(g.claims.has('recap:2026-12'));
});

test('the scheduler waits for 10:00, runs once a day and retries after 15 minutes', async () => {
  let clock = 0;
  let runs = 0;
  let fail = true;
  const tick = createGroupPostScheduler({ now: () => clock, run: async () => { runs += 1; if (fail) throw new Error('db'); } });
  await tick('-1', '2026-12-11', '09:59');
  assert.equal(runs, 0);
  await tick('-1', '2026-12-11', '10:00');
  assert.equal(runs, 1);
  clock += 60_000;
  await tick('-1', '2026-12-11', '10:01');
  assert.equal(runs, 1);
  fail = false;
  clock += 15 * 60_000;
  await tick('-1', '2026-12-11', '10:16');
  await tick('-1', '2026-12-11', '10:17');
  assert.equal(runs, 2);
  await tick('-1', '2026-12-12', '10:00');
  assert.equal(runs, 3);
  await tick(undefined, '2026-12-13', '10:00');
  assert.equal(runs, 3);
});

test('/eu answers a stranger and a member', async () => {
  const sent: string[] = [], keyboards: unknown[] = [];
  const base = {
    today: '2026-12-10',
    stats: async () => ({ held: held(['2026-12-02']), all: v('m1', ['2026-12-02']) }),
    send: async (_: number, html: string, keyboard?: unknown) => { sent.push(html); keyboards.push(keyboard); },
  };
  await handleMyStats(5, 5, 'X', { ...base, member: async () => null });
  assert.match(sent[0], /Nu te găsesc/);
  await handleMyStats(5, 5, 'X', { ...base, member: async () => ({ id: 'm1', full_name: 'Ana Pop' }) });
  assert.match(sent[1], /Statisticile tale, Ana/);
  assert.deepEqual(keyboards, [undefined, [[{ text: 'Contul meu', callback_data: 'ct:open' }]]]);
});
