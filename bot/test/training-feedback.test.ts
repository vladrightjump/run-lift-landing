import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handleUpdate } from '../src/webhook.js';
import { createTrainingFeedback, type TrainingFeedbackPorts } from '../src/training-feedback.js';

const session = '01111111-1111-1111-1111-111111111111';
const note = '02222222-2222-2222-2222-222222222222';
const ANA = { id: 5, first_name: 'Ana' }, VLAD = { id: 900, first_name: 'Vlad' };
const message = { kind: 'note' as const, id: note, name: 'Ana Pop', recipient: '5', date: '2026-10-06', effort: 3, text: 'Mă doare genunchiul', reply: null, reply_by: null };

function fake(over: Partial<TrainingFeedbackPorts> = {}) {
  const sent: { chat: number | string; text: string; keyboard: string; silent?: boolean }[] = [];
  const calls: unknown[][] = [];
  const toasts: (string | undefined)[] = [];
  let clock = 0;
  const feedback = createTrainingFeedback({
    claimQuestion: async () => ({ session, date: '2026-10-06' }),
    claimMessage: async () => null,
    answer: async (...args) => { calls.push(['answer', ...args]); return { status: 'saved', date: '2026-10-06' }; },
    reply: async (...args) => { calls.push(['reply', ...args]); return { status: args[2] === null ? 'open' : 'saved', name: 'Ana Pop' }; },
    send: async (chat, text, keyboard, silent) => { sent.push({ chat, text, keyboard: JSON.stringify(keyboard ?? []), silent }); return { ok: true }; },
    toast: async (_, text) => { toasts.push(text); },
    link: async (id) => `https://t.me/bot?start=nota_${id}`,
    organizers: () => [900, 901],
    alert: async (text) => { calls.push(['alert', text]); },
    closeForms: async (id) => { calls.push(['close', id]); },
    ...over,
  }, () => clock);
  const tap = (from: typeof ANA, data: string, chat = from.id) =>
    feedback.callback({ id: 'q', from, data, message: { message_id: 1, chat: { id: chat, type: chat < 0 ? 'supergroup' : 'private' } } });
  return { feedback, sent, calls, toasts, tap, later: (minutes: number) => { clock += minutes * 60_000; } };
}

test('the question is silent, says who sees the answers and links to the private chat', async () => {
  const { feedback, sent } = fake();
  await feedback.ask('-100');
  assert.equal(sent.length, 1);
  assert.equal(sent[0].silent, true);
  assert.match(sent[0].text, /marți, 6 oct/);
  assert.match(sent[0].text, /Organizatorii văd cine și ce a răspuns\. Grupul nu vede\./);
  for (const part of [`tf:1:${session}`, `tf:4:${session}`, `nota_${session}`]) assert.ok(sent[0].keyboard.includes(part));
  await feedback.ask(undefined);
  assert.equal(sent.length, 1);
});

test('without the bot name the question goes out with the ratings only', async () => {
  const { feedback, sent } = fake({ link: async () => { throw new Error('timeout'); } });
  await feedback.ask('-100');
  assert.ok(sent[0].keyboard.includes(`tf:2:${session}`) && !sent[0].keyboard.includes('url'));
});

test('a tap in the group saves the rating and writes nothing in the chat', async () => {
  const { tap, calls, toasts, sent } = fake();
  await tap(ANA, `tf:3:${session}`, -100);
  assert.deepEqual(calls, [['answer', 5, session, 3, null]]);
  assert.deepEqual(toasts, ['Notat: Greu. Văd doar organizatorii.']);
  assert.equal(sent.length, 0);
});

test('a refused rating says why', async () => {
  for (const status of ['closed', 'not_member'] as const) {
    const { tap, toasts } = fake({ answer: async () => ({ status, date: '2026-10-06' }) });
    await tap(ANA, `tf:3:${session}`, -100);
    assert.match(String(toasts[0]), status === 'closed' ? /două zile/ : /„Vin”/);
    assert.ok(String(toasts[0]).length <= 200);
  }
});

test('the private link takes one message as the note', async () => {
  const { feedback, calls, sent } = fake();
  assert.equal(await feedback.text(ANA, `/start nota_${session}`), true);
  assert.match(sent[0].text, /Organizatorii văd nota cu numele tău/);
  assert.equal(await feedback.text(ANA, ''), true);
  assert.equal(await feedback.text(ANA, 'x'.repeat(601)), true);
  assert.equal(calls.filter(([name]) => name === 'answer').length, 1);
  assert.equal(await feedback.text(ANA, 'Mă doare genunchiul'), true);
  assert.deepEqual(calls.at(-1), ['answer', 5, session, null, 'Mă doare genunchiul']);
  assert.match(sent.at(-1)!.keyboard, new RegExp(`tf:n:${session}`));
  assert.equal(await feedback.text(ANA, 'mulțumesc'), false);
});

test('a command, another button, Renunță and 15 minutes all end the note', async () => {
  const { feedback, tap, later, sent, calls } = fake();
  const open = () => feedback.text(ANA, `/start nota_${session}`);
  await open();
  assert.equal(await feedback.text(ANA, '/eu'), false);
  assert.equal(await feedback.text(ANA, 'text'), false);
  await open(); feedback.close(5);
  assert.equal(await feedback.text(ANA, 'text'), false);
  await open(); await tap(ANA, 'tf:no');
  assert.equal(await feedback.text(ANA, 'text'), false);
  await open(); later(15);
  assert.equal(await feedback.text(ANA, 'text'), true);
  assert.match(sent.at(-1)!.text, /nu a plecat/);
  assert.ok(!calls.some((call) => call[4] === 'text'));
});

test('a failed save keeps the note open for the redelivered message', async () => {
  let fail = true;
  const { feedback } = fake({ answer: async (_, __, ___, text) => {
    if (text && fail) { fail = false; throw new Error('timeout'); }
    return { status: 'saved', date: '2026-10-06' };
  } });
  await feedback.text(ANA, `/start nota_${session}`);
  await assert.rejects(feedback.text(ANA, 'nota'));
  assert.equal(await feedback.text(ANA, 'nota'), true);
});

test('a button tapped while a reply is being saved keeps its own target', async () => {
  let release = () => {};
  const saving = new Promise<void>((resolve) => { release = resolve; });
  const other = note.replaceAll('2', '3');
  const { feedback, tap } = fake({ reply: async (_, __, text) => {
    if (text === 'primul') await saving;
    return { status: text === null ? 'open' : 'saved', name: 'Ana Pop' };
  } });
  await tap(VLAD, `tn:${note}`);
  const first = feedback.text(VLAD, 'primul');
  await tap(VLAD, `tn:${other}`);
  release();
  await first;
  assert.equal(await feedback.text(VLAD, 'al doilea'), true);
});

test('organizers get the note, one answers and the member gets the reply', async () => {
  const queue = [message, { ...message, kind: 'reply' as const, reply: 'Mergi mai ușor', reply_by: 'Vlad' }];
  const { feedback, tap, sent, calls } = fake({ claimMessage: async () => queue.shift() ?? null });
  await feedback.deliver();
  assert.deepEqual(sent.map(({ chat }) => chat), [900, 901, 5]);
  assert.match(sent[0].text, /Ana Pop, după antrenamentul de marți, 6 oct \(Greu\):\n\nMă doare genunchiul/);
  assert.match(sent[2].text, /^Vlad ți-a răspuns.*\n\nMergi mai ușor$/s);
  await tap(VLAD, `tn:${note}`);
  assert.equal(await feedback.text(VLAD, 'Mergi mai ușor'), true);
  assert.deepEqual(calls.at(-1), ['reply', note, 'Vlad', 'Mergi mai ușor']);
});

test('only organizers can answer, and only in private', async () => {
  const { tap, calls } = fake();
  await tap(ANA, `tn:${note}`);
  await tap(VLAD, `tn:${note}`, -100);
  assert.deepEqual(calls, []);
});

test('the second organizer hears that the note has an answer', async () => {
  const { feedback, tap, toasts } = fake({ reply: async () => ({ status: 'answered', name: 'Ana Pop', reply_by: 'Roma' }) });
  await tap(VLAD, `tn:${note}`);
  assert.deepEqual(toasts, ['Roma a răspuns deja.']);
  assert.equal(await feedback.text(VLAD, 'text'), false);
});

test('a reply that cannot reach the member is reported to the organizers', async () => {
  const queue = [{ ...message, kind: 'reply' as const, reply: 'Da', reply_by: 'Vlad' }];
  const { feedback, calls } = fake({ claimMessage: async () => queue.shift() ?? null, send: async () => ({ ok: false }) });
  await feedback.deliver();
  assert.match(String(calls[0][1]), /Ana Pop poate n-a ajuns/);
});

test('a missing function in the database never reaches the scheduler', async () => {
  const missing = async () => { throw Object.assign(new Error('missing'), { code: 'PGRST202' }); };
  const { feedback, sent } = fake({ claimQuestion: missing, claimMessage: missing });
  await feedback.ask('-100');
  await feedback.deliver();
  assert.equal(sent.length, 0);
});

test('through the webhook, /cont ends a waiting note and the next text is not sent', async (t) => {
  Object.assign(process.env, { SUPABASE_URL: 'http://127.0.0.1:9', SUPABASE_SERVICE_ROLE_KEY: 'test-no-key', TELEGRAM_BOT_TOKEN: 'test-no-token', TELEGRAM_GROUP_CHAT_ID: '-100' });
  const notes: unknown[] = [];
  t.mock.method(globalThis, 'fetch', async (url: string | URL, init?: RequestInit) => {
    const name = new URL(String(url)).pathname.split('/').pop();
    if (name === 'telegram_training_answer') {
      notes.push(JSON.parse(String(init?.body)).p_note);
      return Response.json({ status: 'saved', date: '2026-10-06' });
    }
    return Response.json(name === 'telegram_group_memberships' ? [{ state: 'in_group' }]
      : name === 'members' ? [] : { ok: true, result: { message_id: 1, username: 'RunliftFixtureBot' } });
  });
  const write = (text: string) => handleUpdate({ message: { message_id: 1, from: ANA, chat: { id: ANA.id, type: 'private' }, text } });
  await write(`/start nota_${session}`);
  await write('/cont');
  await write('linkul nu merge');
  assert.deepEqual(notes, [null]);
  await write(`/start nota_${session}`);
  await write('Mă doare genunchiul');
  assert.deepEqual(notes, [null, null, 'Mă doare genunchiul']);
});
