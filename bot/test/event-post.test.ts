import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { createEventPost, eventPost, type EventPostPorts, type EventState } from '../src/event-post.js';
import { handleUpdate } from '../src/webhook.js';

process.env.SUPABASE_URL = 'https://supabase.test';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test';
process.env.TELEGRAM_GROUP_CHAT_ID = '-100';
process.env.TELEGRAM_BOT_TOKEN = 'test';
const original = { fetch: globalThis.fetch, error: console.error };
afterEach(() => { globalThis.fetch = original.fetch; console.error = original.error; });

const event = (rest: Partial<EventState> = {}): EventState => ({
  edition: 8, waitlist_open: true, name: 'Run + Lift', starts_at: '2026-12-26T09:00:00Z', place: 'Stadionul <Dinamo>', open: true,
  taken: 8, total: 20, going: [], chat_id: '-100', message_id: 44, ...rest,
});

function fixture(over: Partial<EventPostPorts> = {}) {
  console.error = () => {};
  const calls: [string, ...unknown[]][] = [];
  const note = (name: string, value?: unknown) => async (...args: unknown[]) => { calls.push([name, ...args]); return value as never; };
  const ports: EventPostPorts = {
    claim: async () => null, state: async () => null,
    finish: note('finish'), save: note('save', { status: 'saved', registered: false }),
    post: note('post', { ok: true, result: { message_id: 44 } }), edit: note('edit', { ok: true }),
    toast: note('toast'), open: note('open', { ok: true }), botUrl: async () => 'https://t.me/run_bot?start=eveniment', alert: note('alert'), ...over,
  };
  const feature = createEventPost(ports);
  return {
    ...feature, calls, of: (name: string) => calls.filter(([n]) => n === name),
    tap: (data: string, chat = -100) => feature.callback({ id: 'q', from: { id: 5, first_name: 'Ana' }, data, message: { message_id: 44, chat: { id: chat, type: 'supergroup' } } }),
  };
}

test('the post shows the event in local time, the places and who wants to come', () => {
  const { html, keyboard } = eventPost(event({ going: ['Ana', 'Ion & Co'] }));
  assert.match(html, /Ediția 8/);
  assert.match(html, /Sâmbătă, 26 decembrie, 11:00/);
  assert.match(html, /Stadionul &lt;Dinamo&gt;/);
  assert.match(html, /8 din 20/);
  assert.match(html, /Ana, Ion &amp; Co/);
  assert.deepEqual(keyboard[0].map((b) => b.callback_data), ['ev:yes:8', 'ev:no:8']);
  assert.match(eventPost(event({ taken: 20 })).html, /te poți pune pe lista de așteptare/);
  assert.match(eventPost(event({ taken: 20, waitlist_open: false })).html, /lista de așteptare s-au ocupat/);
  const closed = eventPost(event({ open: false }));
  assert.match(closed.html, /s-au închis/);
  assert.deepEqual(closed.keyboard, []);
});

test('a claimed edition is posted and recorded', async () => {
  const f = fixture({ claim: async () => ({ ...event(), attempts: 1 }) });
  await f.tick('-100', '10:00');
  assert.equal(f.of('post').length, 1);
  assert.deepEqual(f.of('finish'), [['finish', 8, 'sent', 44]]);
  assert.equal(f.of('alert').length, 0);
});

test('nothing is claimed at night, but the post stays current', async () => {
  let claims = 0;
  const f = fixture({ claim: async () => { claims++; return null; }, state: async () => event() });
  for (const hhmm of ['08:59', '21:00', '23:30']) await f.tick('-100', hhmm);
  assert.equal(claims, 0);
  assert.equal(f.of('edit').length, 1);
  await f.tick(undefined, '10:00');
  assert.equal(claims, 0);
});

test('a refusal is released for a later try and reported once', async () => {
  for (const attempts of [1, 2]) {
    const f = fixture({ claim: async () => ({ ...event(), attempts }), post: async () => ({ ok: false, error_code: 403 }) });
    await f.tick('-100', '10:00');
    assert.deepEqual(f.of('finish'), [['finish', 8, 'failed']]);
    assert.equal(f.of('alert').length, attempts === 1 ? 1 : 0);
  }
});

test('a post without an answer from Telegram is never repeated', async () => {
  const f = fixture({ claim: async () => ({ ...event(), attempts: 1 }), post: async () => { throw new Error('timeout'); } });
  await f.tick('-100', '10:00');
  assert.deepEqual(f.of('finish'), [['finish', 8, 'unconfirmed']]);
  assert.equal(f.of('alert').length, 1);
});

test('the post is edited only when something changed', async () => {
  let now = event();
  const f = fixture({ state: async () => now });
  await f.tick('-100', '10:00');
  await f.tick('-100', '10:01');
  assert.equal(f.of('edit').length, 1);
  now = event({ place: 'Alt loc' });
  await f.tick('-100', '10:02');
  assert.equal(f.of('edit').length, 2);
});

test('a deleted post is not edited every minute, a rate limit is tried again', async () => {
  for (const [error_code, edits] of [[400, 1], [429, 2]]) {
    let count = 0;
    const f = fixture({ state: async () => event(), edit: async () => { count++; return { ok: false, error_code, description: 'x' }; } });
    await f.tick('-100', '10:00');
    await f.tick('-100', '10:01');
    assert.equal(count, edits);
  }
});

test('taps during an edit end with one edit that has them all', async () => {
  let going: string[] = [];
  let release = () => {};
  const shown: string[] = [];
  const f = fixture({
    state: async () => event({ going: [...going] }),
    edit: async (_chat, _id, html) => { shown.push(html); if (shown.length === 1) await new Promise<void>((r) => { release = r; }); return { ok: true }; },
  });
  going = ['Ana'];
  const first = f.tap('ev:yes:8');
  while (!shown.length) await new Promise((r) => setImmediate(r));
  going = ['Ana', 'Ion'];
  const second = f.tap('ev:yes:8');
  going = ['Ana', 'Ion', 'Dan'];
  const third = f.tap('ev:yes:8');
  await new Promise((r) => setImmediate(r));
  release();
  await Promise.all([first, second, third]);
  assert.equal(shown.length, 2);
  assert.match(shown[1], /Ana, Ion, Dan/);
});

test('"Vin" opens the private chat; the other answers only show a notice', async () => {
  const f = fixture();
  await f.tap('ev:yes:8');
  assert.deepEqual(f.of('save'), [['save', 8, 5, 'Ana', 'yes']]);
  assert.deepEqual(f.of('open'), [['open', 'q', 'https://t.me/run_bot?start=eveniment']]);
  for (const [data, over, text] of [
    ['ev:no:8', {}, /Notat/],
    ['ev:yes:8', { save: async () => ({ status: 'saved', registered: true }) }, /trimis deja/],
    ['ev:no:8', { save: async () => ({ status: 'saved', registered: true }) }, /organizator/],
    ['ev:yes:7', { save: async () => ({ status: 'closed' }) }, /s-au închis/],
    ['ev:yes:8', { save: async () => { throw new Error('down'); } }, /Apasă din nou/],
    ['ev:yes:8', { botUrl: async () => undefined }, /\/eveniment/],
  ] as [string, Partial<EventPostPorts>, RegExp][]) {
    const g = fixture(over);
    await g.tap(data);
    assert.equal(g.of('open').length, 0);
    assert.match(String(g.of('toast')[0][2]), text);
  }
});

test('when Telegram refuses to open the chat, the person learns what to write', async () => {
  const f = fixture({ open: async () => ({ ok: false, error_code: 400 }) });
  await f.tap('ev:yes:8');
  assert.match(String(f.of('toast')[0][2]), /\/eveniment/);
});

test('a tap outside the training group saves nothing', async () => {
  const f = fixture();
  await f.tap('ev:yes:8', 5);
  assert.equal(f.of('save').length, 0);
  assert.equal(f.of('open').length, 0);
});

test('from the group button to the bot chat, over the real client', async () => {
  const sent: { method: string; body: any; schema: string | null }[] = [];
  globalThis.fetch = async (url, init) => {
    const method = String(url).split('?')[0].split('/').at(-1)!;
    sent.push({ method, body: JSON.parse(String(init?.body ?? 'null')), schema: new Headers(init?.headers).get('content-profile') });
    if (method === 'event_group_answer') return Response.json({ status: 'saved', registered: false });
    if (method === 'getMe') return Response.json({ ok: true, result: { id: 1, username: 'run_bot' } });
    return Response.json(method === 'answerCallbackQuery' ? { ok: true } : null);
  };
  assert.equal(await handleUpdate({ callback_query: { id: 'q', from: { id: 5, first_name: 'Ana' }, data: 'ev:yes:8', message: { message_id: 44, chat: { id: -100, type: 'supergroup' } } } }), true);
  const answer = sent.find((c) => c.method === 'event_group_answer')!;
  assert.equal(answer.schema, 'runlift');
  assert.deepEqual(answer.body, { p_edition: 8, p_telegram_id: 5, p_name: 'Ana', p_response: 'yes' });
  assert.deepEqual(sent.find((c) => c.method === 'answerCallbackQuery')!.body, { callback_query_id: 'q', url: 'https://t.me/run_bot?start=eveniment' });
});
