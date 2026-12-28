import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTrainingFeedback, type TrainingFeedbackPorts } from '../src/training-feedback.js';

const session = '01111111-1111-1111-1111-111111111111';
const ANA = { id: 5, first_name: 'Ana' };

function fake(over: Partial<TrainingFeedbackPorts> = {}) {
  const sent: { chat: number; text: string; keyboard: string }[] = [];
  const calls: unknown[][] = [];
  const toasts: (string | undefined)[] = [];
  const feedback = createTrainingFeedback({
    claimAsk: async () => null,
    answer: async (...args) => { calls.push(['answer', ...args]); return { status: 'saved' }; },
    send: async (chat, text, keyboard) => { sent.push({ chat, text, keyboard: JSON.stringify(keyboard) }); return { ok: true }; },
    toast: async (_, text) => { toasts.push(text); },
    write: async (...args) => { calls.push(['write', ...args]); },
    ...over,
  });
  const tap = (from: typeof ANA, data: string, chat = from.id) =>
    feedback.callback({ id: 'q', from, data, message: { message_id: 1, chat: { id: chat, type: chat < 0 ? 'supergroup' : 'private' } } });
  return { feedback, sent, calls, toasts, tap };
}

test('the question goes in private to each person and says who sees the answers', async () => {
  const queue = ['5', '6'].map((telegram) => ({ session, date: '2026-10-06', telegram }));
  const { feedback, sent } = fake({ claimAsk: async () => queue.shift() ?? null });
  await feedback.ask();
  assert.deepEqual(sent.map(({ chat }) => chat), [5, 6]);
  assert.match(sent[0].text, /marți, 6 oct\?\n\nOrganizatorii văd răspunsul cu numele tău\. Grupul nu îl vede\./);
  for (const part of [`tf:1:${session}`, `tf:4:${session}`, `tf:n:${session}`]) assert.ok(sent[0].keyboard.includes(part));
});

test('one refused message does not stop the others', async () => {
  const queue = ['5', '6'].map((telegram) => ({ session, date: '2026-10-06', telegram }));
  const tried: number[] = [];
  const { feedback } = fake({ claimAsk: async () => queue.shift() ?? null, send: async (chat) => {
    tried.push(chat);
    if (chat === 5) throw new Error('timeout');
    return { ok: true };
  } });
  await feedback.ask();
  assert.deepEqual(tried, [5, 6]);
});

test('a tap saves the rating and sends no other message', async () => {
  const { tap, calls, toasts, sent } = fake();
  await tap(ANA, `tf:3:${session}`);
  assert.deepEqual(calls, [['answer', 5, session, 3]]);
  assert.deepEqual(toasts, ['Notat: Greu. Văd doar organizatorii.']);
  assert.equal(sent.length, 0);
});

test('a refused rating says why', async () => {
  for (const status of ['closed', 'not_member'] as const) {
    const { tap, toasts } = fake({ answer: async () => ({ status }) });
    await tap(ANA, `tf:3:${session}`);
    assert.match(String(toasts[0]), status === 'closed' ? /două zile/ : /„Vin”/);
    assert.ok(String(toasts[0]).length <= 200);
  }
});

test('the button opens a message about that training, only in private', async () => {
  const { tap, calls } = fake();
  await tap(ANA, `tf:n:${session}`, -100);
  await tap(ANA, `tf:n:${session}`);
  assert.deepEqual(calls, [['write', 5, session]]);
});

test('a missing function in the database never reaches the scheduler', async () => {
  const missing = async () => { throw Object.assign(new Error('missing'), { code: 'PGRST202' }); };
  const { feedback, sent } = fake({ claimAsk: missing });
  await feedback.ask();
  assert.equal(sent.length, 0);
});
