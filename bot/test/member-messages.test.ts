import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMemberMessages, type MemberMessagesPorts } from '../src/member-messages.js';
import { handleUpdate } from '../src/webhook.js';

const session = '01111111-1111-1111-1111-111111111111';
const id = '02222222-2222-2222-2222-222222222222';
const ANA = { id: 5, first_name: 'Ana' }, VLAD = { id: 900, first_name: 'Vlad' };
const fromAna = { id, text: 'Mă doare genunchiul', name: 'Ana Pop', recipient: '5', author: null, date: null, effort: null };
const toAna = { ...fromAna, author: 'Vlad', text: 'Mergi mai ușor' };

/** Telegram numbers the messages of a chat. */
let n = 0;

function fake(over: Partial<MemberMessagesPorts> = {}) {
  const sent: { chat: number; text: string; keyboard: string }[] = [];
  const writes: { chat: number; session: string | null; text: string; request: string }[] = [];
  const calls: unknown[][] = [];
  const toasts: (string | undefined)[] = [];
  let clock = 0;
  const messages = createMemberMessages({
    claim: async () => null,
    delivered: async (...args) => { calls.push(['delivered', ...args]); },
    write: async (chat, about, text, request) => {
      if (text !== null) writes.push({ chat, session: about, text, request });
      return { status: text === null ? 'open' : 'saved', date: about && '2026-10-06' };
    },
    reply: async (message, author, text) => {
      if (text !== null) calls.push(['reply', message, author, text]);
      return { status: text === null ? 'open' : 'saved', name: 'Ana Pop', telegram: true, answer: null };
    },
    send: async (chat, text, keyboard) => { sent.push({ chat, text, keyboard: JSON.stringify(keyboard ?? []) }); return { ok: true }; },
    toast: async (_, text) => { toasts.push(text); },
    organizers: () => [900, 901],
    alert: async (text) => { calls.push(['alert', text]); },
    closeForms: async () => {},
    ...over,
  }, () => clock);
  const tap = (from: typeof ANA, data: string, chat = from.id) =>
    messages.callback({ id: 'q', from, data, message: { message_id: 1, chat: { id: chat, type: chat < 0 ? 'supergroup' : 'private' } } });
  /** The first button of the last message. */
  const button = () => JSON.parse(sent.at(-1)!.keyboard)[0][0].callback_data as string;
  return { messages, sent, writes, calls, toasts, tap, button, later: (minutes: number) => { clock += minutes * 60_000; } };
}

test('/scrie and the group button take one message for the organizers', async () => {
  for (const command of ['/scrie', '/scrie@RunliftBot', '/start scrie']) {
    const { messages, sent, writes, button } = fake();
    assert.equal(await messages.text(ANA, command, ++n), true);
    assert.match(sent[0].text, /Îl văd doar organizatorii, cu numele tău/);
    assert.equal(await messages.text(ANA, '', ++n), true);
    assert.equal(await messages.text(ANA, 'x'.repeat(1001), ++n), true);
    assert.equal(await messages.text(ANA, 'Pot veni cu un prieten?', ++n), true);
    assert.deepEqual(writes.map((w) => [w.chat, w.session, w.text]), [[5, null, 'Pot veni cu un prieten?']]);
    assert.equal(button(), 'tm:w');
    assert.equal(await messages.text(ANA, 'mulțumesc', ++n), false);
  }
});

test('a message about a training keeps its training', async () => {
  const { messages, sent, writes } = fake();
  await messages.open(5, session);
  assert.match(sent[0].text, /^Cum a fost antrenamentul de marți, 6 oct\?/);
  await messages.text(ANA, 'Greu', ++n);
  assert.equal(writes[0].session, session);
});

test('text written without a button goes only after a confirmation, once', async () => {
  const { messages, sent, writes, tap, toasts, button } = fake();
  await messages.offer(5, 'Bună', ++n);
  await messages.offer(5, 'Azi nu ajung', ++n);
  assert.match(sent[0].text, /^Trimit mesajul acesta organizatorilor\?/);
  assert.match(sent[1].text, /^Trimit mesajele acestea/);
  assert.equal(writes.length, 0);
  const send = button();
  await tap(ANA, send); await tap(ANA, send);
  assert.deepEqual(writes.map(({ text }) => text), ['Bună\nAzi nu ajung']);
  assert.match(String(toasts.at(-1)), /a plecat deja/);
});

test('the offer ends with Nu and after 15 minutes', async () => {
  const { messages, writes, tap, button, later } = fake();
  await messages.offer(5, 'unu', ++n);
  const first = button();
  await tap(ANA, 'tm:no'); await tap(ANA, first);
  await messages.offer(5, 'doi', ++n);
  const second = button();
  later(15); await tap(ANA, second);
  assert.equal(writes.length, 0);
});

test('/scrie with the text after it asks before sending', async () => {
  const { messages, sent, writes, tap, button } = fake();
  assert.equal(await messages.text(ANA, '/scrie Nu pot veni marți', ++n), true);
  assert.match(sent[0].text, /^Trimit mesajul acesta/);
  await tap(ANA, button());
  assert.deepEqual(writes.map(({ text }) => text), ['Nu pot veni marți']);
});

/** Holds every save of `first` until released, like a slow database. */
const slow = (first: string) => {
  let release = () => {};
  const saving = new Promise<void>((resolve) => { release = resolve; });
  const requests = new Map<string, string>();
  return { requests, release: () => release(), write: async (_: number, __: string | null, text: string | null, request: string | null) => {
    if (text) requests.set(text, request!);
    if (text === first) await saving;
    return { status: text ? 'saved' as const : 'open' as const, date: null };
  } };
};

test('two messages that arrive together are two messages', async () => {
  const { requests, release, write } = slow('unu');
  const { messages } = fake({ write });
  await messages.open(5);
  const both = [messages.text(ANA, 'unu', ++n), messages.text(ANA, 'doi', ++n)];
  release();
  assert.deepEqual(await Promise.all(both), [true, true]);
  assert.equal(new Set(requests.values()).size, 2);
});

test('what is written while an offer is being saved becomes a new offer', async () => {
  const { requests, release, write } = slow('unu');
  const { messages, tap, button, sent } = fake({ write });
  await messages.offer(5, 'unu', ++n);
  const first = tap(ANA, button());
  await messages.offer(5, 'doi', ++n);
  assert.match(sent.at(-1)!.text, /^Trimit mesajul acesta/);
  const second = button();
  release(); await first;
  await tap(ANA, second);
  assert.deepEqual([...requests.keys()], ['unu', 'doi']);
  assert.equal(new Set(requests.values()).size, 2);
});

test('an old Trimite never sends more than it showed, and a failed one can be tapped again', async () => {
  let fails = true;
  const written: string[] = [];
  const { messages, tap, button, toasts } = fake({ write: async (_, __, text) => {
    if (fails) { fails = false; throw new Error('timeout'); }
    written.push(text!);
    return { status: 'saved', date: null };
  } });
  await messages.offer(5, 'unu', ++n);
  const old = button();
  await messages.offer(5, 'doi', ++n);
  await tap(ANA, old);
  assert.match(String(toasts.at(-1)), /Ai mai scris între timp/);
  await assert.rejects(tap(ANA, button()));
  await tap(ANA, button());
  assert.deepEqual(written, ['unu\ndoi']);
});

test('a command, another button, Renunță and 15 minutes all end the message', async () => {
  const { messages, tap, later, sent, writes } = fake();
  const open = () => tap(ANA, 'tm:w');
  await open();
  assert.equal(await messages.text(ANA, '/eu', ++n), false);
  assert.equal(await messages.text(ANA, 'text', ++n), false);
  await open(); messages.close(5);
  assert.equal(await messages.text(ANA, 'text', ++n), false);
  await open(); await tap(ANA, 'tm:no');
  assert.equal(await messages.text(ANA, 'text', ++n), false);
  await open(); later(15);
  assert.equal(await messages.text(ANA, 'text', ++n), true);
  assert.match(sent.at(-1)!.text, /nu a plecat/);
  assert.equal(writes.length, 0);
});

test('a refused message says why', async () => {
  for (const [status, why] of [['not_member', /„Vin”/], ['too_many', /20 de mesaje/]] as const) {
    const closed = fake({ write: async () => ({ status, date: null }) });
    await closed.messages.text(ANA, '/scrie', ++n);
    assert.match(closed.sent[0].text, why);
    assert.equal(await closed.messages.text(ANA, 'text', ++n), false);
  }
});

test('a failed save keeps the message open and repeats the same request', async () => {
  const requests: string[] = [];
  const { messages } = fake({ write: async (_, __, text, request) => {
    if (text) { requests.push(request!); if (requests.length === 1) throw new Error('timeout'); }
    return { status: text ? 'saved' : 'open', date: null };
  } });
  await messages.open(5);
  await assert.rejects(messages.text(ANA, 'mesaj', 7));
  assert.equal(await messages.text(ANA, 'mesaj', 7), true);
  assert.equal(requests[0], requests[1]);
});

test('a button tapped while a reply is being saved keeps its own target', async () => {
  let release = () => {};
  const saving = new Promise<void>((resolve) => { release = resolve; });
  const { messages, tap } = fake({ reply: async (_, __, text) => {
    if (text === 'primul') await saving;
    return { status: text === null ? 'open' : 'saved', name: 'Ana Pop' };
  } });
  await tap(VLAD, `tr:${id}`);
  const first = messages.text(VLAD, 'primul', ++n);
  await tap(VLAD, `tr:${id.replaceAll('2', '3')}`);
  release();
  await first;
  assert.equal(await messages.text(VLAD, 'al doilea', ++n), true);
});

test('organizers get the message, one answers and the member gets the reply', async () => {
  const queue = [fromAna, { ...fromAna, date: '2026-10-06', effort: 3 }, toAna];
  const { messages, tap, sent, calls } = fake({ claim: async () => queue.shift() ?? null });
  await messages.deliver();
  assert.deepEqual(sent.map(({ chat }) => chat), [900, 901, 900, 901, 5]);
  assert.equal(sent[0].text, '💬 Ana Pop:\n\nMă doare genunchiul');
  assert.match(sent[2].text, /Ana Pop, după antrenamentul de marți, 6 oct \(Greu\):/);
  assert.equal(sent[4].text, '💬 Vlad, organizator:\n\nMergi mai ușor');
  assert.deepEqual(calls, [['delivered', id, true]]);
  await tap(VLAD, `tr:${id}`);
  await messages.text(VLAD, 'Vino mai devreme', ++n);
  assert.deepEqual(calls.at(-1), ['reply', id, 'Vlad', 'Vino mai devreme']);
  assert.match(sent.at(-1)!.text, /Am trimis răspunsul pentru Ana Pop/);
});

test('only organizers can answer, and only in private', async () => {
  const { tap, messages, calls } = fake();
  await tap(ANA, `tr:${id}`);
  await tap(VLAD, `tr:${id}`, -100);
  assert.equal(await messages.text(VLAD, 'text', ++n), false);
  assert.equal(await messages.text(ANA, 'text', ++n), false);
  assert.deepEqual(calls, []);
});

test('the second organizer sees the first answer and can still add something', async () => {
  const { messages, tap, sent } = fake({ reply: async () => ({ status: 'open', name: 'Ana Pop', answer: { author: 'Roma', text: 'Da' } }) });
  await tap(VLAD, `tr:${id}`);
  assert.match(sent[0].text, /^Roma i-a răspuns deja: „Da”\n\nScrie răspunsul/);
  assert.equal(await messages.text(VLAD, 'text', ++n), true);
});

test('an answer that came in the meantime is shown after the reply is saved', async () => {
  const { messages, tap, sent, button } = fake({ reply: async (_, __, text) => text === null ? { status: 'open', name: 'Ana Pop', answer: null }
    : { status: 'saved', name: 'Ana Pop', telegram: true, answer: { author: 'Roma', text: 'Da' } } });
  await tap(VLAD, `tr:${id}`);
  await messages.text(VLAD, 'Sigur', ++n);
  assert.match(sent.at(-1)!.text, /Am trimis răspunsul pentru Ana Pop\.\n\nÎntre timp i-a răspuns și Roma: „Da”/);
  assert.equal(button(), `tr:${id}`);
});

test('the organizer hears where the reply went', async () => {
  for (const [state, what] of [[{ status: 'saved', telegram: false }, /în contul de pe site/], [{ status: 'unreachable' }, /Nu mai am pe unde/], [{ status: 'missing' }, /nu mai există/]] as const) {
    const { messages, tap, sent } = fake({ reply: async (_, __, text) => text === null ? { status: 'open', name: 'Ana Pop' } : { ...state, name: 'Ana Pop' } });
    await tap(VLAD, `tr:${id}`);
    await messages.text(VLAD, 'text', ++n);
    assert.match(sent.at(-1)!.text, what);
  }
});

test('a message that cannot reach the member is marked and reported, and the next one still goes', async () => {
  const queue = [toAna, { ...toAna, recipient: '6', name: 'Ion Rusu' }];
  const { messages, calls } = fake({ claim: async () => queue.shift() ?? null, send: async (chat) => {
    if (chat === 5) throw new Error('timeout');
    return { ok: true };
  } });
  await messages.deliver();
  assert.deepEqual(calls[0], ['delivered', id, false]);
  assert.match(String(calls[1][1]), /Ana Pop poate n-a ajuns/);
  assert.deepEqual(calls[2], ['delivered', id, true]);
});

test('a missing function in the database never reaches the scheduler', async () => {
  const { messages, sent } = fake({ claim: async () => { throw Object.assign(new Error('missing'), { code: 'PGRST202' }); } });
  await messages.deliver();
  assert.equal(sent.length, 0);
});

test('through the webhook: /cont ends a message, and stray text from a member is offered', async (t) => {
  Object.assign(process.env, { SUPABASE_URL: 'http://127.0.0.1:9', SUPABASE_SERVICE_ROLE_KEY: 'test-no-key', TELEGRAM_BOT_TOKEN: 'test-no-token', TELEGRAM_GROUP_CHAT_ID: '-100' });
  const written: unknown[] = [], said: string[] = [];
  let state = 'in_group';
  t.mock.method(globalThis, 'fetch', async (url: string | URL, init?: RequestInit) => {
    const name = new URL(String(url)).pathname.split('/').pop();
    if (name === 'telegram_message') {
      const { p_text } = JSON.parse(String(init?.body));
      if (p_text !== null) written.push(p_text);
      return Response.json({ status: p_text === null ? 'open' : 'saved', date: null });
    }
    if (name === 'claim_member_message') return Response.json(null);
    if (name === 'sendMessage') said.push(JSON.parse(String(init?.body)).text);
    return Response.json(name === 'telegram_group_memberships' ? [{ state }]
      : name === 'members' ? [{ id, full_name: 'Ana Pop' }] : { ok: true, result: { message_id: 1, username: 'RunliftFixtureBot' } });
  });
  const write = (text: string) => handleUpdate({ message: { message_id: 1, from: ANA, chat: { id: ANA.id, type: 'private' }, text } });
  await write('/scrie');
  await write('/cont');
  await write('linkul nu merge');
  assert.deepEqual(written, []);
  assert.match(said.at(-1)!, /Trimit mesajul acesta organizatorilor/);
  await write('/scrie');
  await write('Mă doare genunchiul');
  assert.deepEqual(written, ['Mă doare genunchiul']);
  // Someone removed from the group is not offered anything.
  state = 'kicked';
  const before = said.length;
  await write('Salut');
  assert.equal(said.length, before);
});
