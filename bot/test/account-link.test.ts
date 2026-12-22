import { test } from 'node:test';
import assert from 'node:assert/strict';
import { accountLinkCallback, accountLinkText, type AccountLinkPorts } from '../src/account-link.js';
import { redrawStalePolls } from '../src/jobs/stale-polls.js';

const code = 'a'.repeat(32);
function fake(status: string) {
  const calls: unknown[][] = [];
  const ports: AccountLinkPorts = {
    async link(...args) { calls.push(['link', ...args]); return { status, email: 'an***@example.com' } as never; },
    async send(...args) { calls.push(['send', ...args]); },
    async answer(...args) { calls.push(['answer', ...args]); },
    async edit(...args) { calls.push(['edit', ...args]); },
  };
  return { calls, ports };
}

test('the link from the site asks whose account it is and links nothing by itself', async () => {
  const { calls, ports } = fake('confirm');
  assert.equal(await accountLinkText(5, `/start cont_${code}`, ports), true);
  assert.deepEqual(calls[0], ['link', code, 5, false]);
  assert.match(String(calls[1][2]), /an\*\*\*@example\.com/);
  assert.match(JSON.stringify(calls[1][3]), new RegExp(`ac:ok:${code}`));
  assert.equal(calls.length, 2);
});

test('other /start links and malformed codes go to the usual flow', async () => {
  const { calls, ports } = fake('confirm');
  for (const text of ['/start', '/start training', '/start cont_x', `/start cont_${code}1`]) {
    assert.equal(await accountLinkText(5, text, ports), false);
  }
  assert.equal(calls.length, 0);
});

test('an expired link explains how to get a new one', async () => {
  const { calls, ports } = fake('expired');
  await accountLinkText(5, `/start cont_${code}`, ports);
  assert.match(String(calls[1][2]), /expirat/);
});

test('confirming links the account; declining only closes the question', async () => {
  const yes = fake('linked');
  await accountLinkCallback({ id: 'q', from: { id: 5 }, data: `ac:ok:${code}`, message: { message_id: 9, chat: { id: 5 } } }, yes.ports);
  assert.deepEqual(yes.calls[0], ['link', code, 5, true]);
  assert.match(String(yes.calls[2][3]), /conectat/);
  const no = fake('linked');
  await accountLinkCallback({ id: 'q', from: { id: 5 }, data: 'ac:no', message: { message_id: 9, chat: { id: 5 } } }, no.ports);
  assert.deepEqual(no.calls.map((c) => c[0]), ['answer', 'edit']);
});

test('a stale poll is unmarked before the redraw and marked again when it fails', async () => {
  const log: string[] = [];
  await redrawStalePolls({
    stale: async () => ['2026-12-24', '2026-12-29'],
    mark: async (date, stale) => { log.push(`${date} ${stale}`); },
    redraw: async (date) => { log.push(`${date} redraw`); return date === '2026-12-29' ? 'Telegram' : null; },
  });
  assert.deepEqual(log, ['2026-12-24 false', '2026-12-24 redraw', '2026-12-29 false', '2026-12-29 redraw', '2026-12-29 true']);
});
