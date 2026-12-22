import { test } from 'node:test';
import assert from 'node:assert/strict';
import { accessNotices } from '../src/jobs/access-notices.js';

test('each decision is sent once and a blocked chat does not stop the next one', async () => {
  const actions = ['approve', 'decline', 'revoke', 'enable', 'disable', 'decline_online', 'enable_events', 'disable_events'];
  const queue = actions.map((action, i) => ({ id: i + 1, recipient: String(100 + i), action }));
  const sent: string[] = [], outcomes: boolean[] = [];
  await accessNotices({
    claim: async () => queue.shift() ?? null,
    finish: async (_, ok) => { outcomes.push(ok); },
    send: async (id, text) => {
      sent.push(text);
      if (id === 101) return { ok: false };
      if (id === 102) throw new Error('timeout');
      return { ok: true };
    },
  });
  assert.equal(new Set(sent).size, actions.length);
  assert.deepEqual(outcomes, [true, false, false, true, true, true, true, true]);
});

test('a missing function in the database never reaches the scheduler', async () => {
  await accessNotices({
    claim: async () => { throw Object.assign(new Error('missing'), { code: 'PGRST202' }); },
    finish: async () => {}, send: async () => ({ ok: true }),
  });
});
