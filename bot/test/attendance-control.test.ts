import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AttendanceControl, type AttendancePorts, type CardSession } from '../src/attendance-control.js';
import type { InlineKeyboard } from '../src/lib/telegram.js';

const sessions: CardSession[] = [
  { id: 's2', session_date: '2026-12-17', starts_at: '19:00:00', location: 'Parcul Valea Morilor' },
  { id: 's1', session_date: '2026-12-15', starts_at: '19:00:00', location: 'Parcul <Central>' },
];

function fixture() {
  const responses: Record<string, Map<string, 'yes' | 'no'>> = { s2: new Map([['a', 'yes']]), s1: new Map() };
  const writes: [string, string, string, number][] = [];
  const out: { text: string; kb: InlineKeyboard }[] = [];
  const toasts: (string | undefined)[] = [];
  let now = 0;
  const ports: AttendancePorts = {
    organizers: [100],
    now: () => now,
    today: '2026-12-18',
    sessions: async () => sessions,
    members: async () => [{ id: 'a', full_name: 'Ana Pop' }, { id: 'b', full_name: 'Ion' }],
    responses: async (id) => new Map(responses[id]),
    set: async (s, m, r, org) => { writes.push([s, m, r, org]); responses[s].set(m, r); },
    send: async (_, text, kb) => { out.push({ text, kb }); },
    edit: async (_, __, text, kb) => { out.push({ text, kb }); },
    answer: async (_, text) => { toasts.push(text); },
  };
  const control = new AttendanceControl();
  const input = { chatId: 100, fromId: 100, fromName: 'Vlad', chatType: 'private' };
  const tap = (data: string, over = {}) => control.callback({ ...input, id: 'cb', messageId: 7, data, ...over }, ports);
  const button = (label: RegExp) => out.at(-1)!.kb.flat().find((b) => label.test(b.text))!.callback_data;
  return { control, ports, input, out, writes, toasts, tap, button, later: (ms: number) => { now += ms; } };
}

test('only an organizer in a private chat gets the card', async () => {
  const f = fixture();
  assert.equal(await f.control.text({ ...f.input, text: '/altceva' }, f.ports), false);
  assert.equal(await f.control.text({ ...f.input, fromId: 5, chatId: 5, text: '/prezenta' }, f.ports), true);
  assert.equal(await f.control.text({ ...f.input, chatType: 'group', text: '/prezenta' }, f.ports), true);
  assert.equal(f.out.length, 0);
});

test('the card shows the latest training and toggles a member on tap', async () => {
  const f = fixture();
  await f.control.text({ ...f.input, text: '/prezenta' }, f.ports);
  assert.match(f.out[0].text, /joi, 17 dec/);
  assert.match(f.out[0].text, /Au venit: <b>1<\/b>/);
  assert.deepEqual(f.out[0].kb[0].map((b) => b.text), ['✅ Ana P.', '▫️ Ion']);
  await f.tap(f.button(/Ion/));
  assert.deepEqual(f.writes, [['s2', 'b', 'yes', 100]]);
  assert.match(f.out.at(-1)!.text, /Au venit: <b>2<\/b>/);
  await f.tap(f.button(/Ana/));
  assert.deepEqual(f.writes.at(-1), ['s2', 'a', 'no', 100]);
});

test('◀ goes to the previous training and escapes its place', async () => {
  const f = fixture();
  await f.control.text({ ...f.input, text: '/prezenta' }, f.ports);
  await f.tap(f.button(/Anterior/));
  assert.match(f.out.at(-1)!.text, /marți, 15 dec/);
  assert.match(f.out.at(-1)!.text, /Parcul &lt;Central&gt;/);
  assert.ok(f.out.at(-1)!.kb.flat().some((b) => /Următor/.test(b.text)));
  assert.ok(!f.out.at(-1)!.kb.flat().some((b) => /Anterior/.test(b.text)));
});

test('someone else, an expired card or Gata cannot write', async () => {
  const f = fixture();
  await f.control.text({ ...f.input, text: '/prezenta' }, f.ports);
  const ion = f.button(/Ion/);
  await f.tap(ion, { fromId: 5, chatId: 5 });
  await f.tap(f.button(/Gata/));
  assert.match(f.out.at(-1)!.text, /Salvat/);
  await f.tap(ion);
  assert.equal(f.writes.length, 0);
  await f.control.text({ ...f.input, text: '/prezenta' }, f.ports);
  const again = f.button(/Ion/);
  f.later(31 * 60_000);
  await f.tap(again);
  assert.equal(f.writes.length, 0);
  assert.match(f.toasts.at(-1) ?? '', /expirat/);
});
