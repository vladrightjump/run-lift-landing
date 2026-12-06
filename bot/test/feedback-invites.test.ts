import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { createFeedbackInviteWorker } from '../src/jobs/feedback-invites.js';

const GROUP = '-100019781';
const originalFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = originalFetch; });

process.env.SUPABASE_URL = 'https://supabase.test';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-role';
process.env.TELEGRAM_BOT_TOKEN = 'test-bot';

const CLAIM = 'claim_telegram_feedback_invite';
const FINISH = 'finish_telegram_feedback_invite';
const groupInvite = { id: 'group-invite', member_id: null, telegram_user_id: null };
const privateInvite = { id: 'member-invite', member_id: 'member', telegram_user_id: 42 };
type Invite = { id: string; member_id: string | null; telegram_user_id: number | null; message?: string };
type Call = { method: string; body: Record<string, unknown> };

function fixture(invites: Invite[], options: {
  chat?: { id: number; type: string };
  username?: string;
  memberStatus?: string;
  missingSchema?: boolean;
  standardOnlySchema?: boolean;
  finishError?: boolean;
  claimGate?: Promise<unknown>;
  send?: () => Response;
} = {}) {
  const calls: Call[] = [];
  const queue = [...invites];
  const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), {
    status, headers: { 'Content-Type': 'application/json' },
  });
  globalThis.fetch = async (input, init) => {
    const method = String(input).split('/').at(-1) ?? '';
    const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
    calls.push({ method, body });
    switch (method) {
      case CLAIM:
        await options.claimGate;
        return options.missingSchema || (options.standardOnlySchema && body.p_include_custom)
          ? json({ code: 'PGRST202' }, 404) : json(queue.shift() ?? null);
      case FINISH:
        return options.finishError ? json({ code: '42501' }, 403) : json(null);
      case 'getMe':
        return json({ ok: true, result: { id: 1, username: options.username ?? 'RunLiftBot' } });
      case 'getChat':
        return json({ ok: true, result: options.chat ?? { id: Number(GROUP), type: 'supergroup' } });
      case 'getChatMember':
        return json({ ok: true, result: { status: options.memberStatus ?? 'member', user: { id: body.user_id } } });
      case 'sendMessage':
        return options.send?.() ?? json({ ok: true, result: { message_id: 7 } });
      default:
        throw new Error('Unexpected test operation ' + method);
    }
  };
  return {
    calls,
    sends: () => calls.filter(call => call.method === 'sendMessage').map(call => call.body),
    outcomes: () => calls.filter(call => call.method === FINISH).map(call => call.body),
  };
}

test('claims before sending to the verified group or solely to the linked current member', async () => {
  const f = fixture([groupInvite, privateInvite]);
  await createFeedbackInviteWorker()(GROUP);

  assert.deepEqual(f.calls.filter(call => [CLAIM, 'getChatMember', 'sendMessage', FINISH].includes(call.method))
    .map(call => call.method), [CLAIM, 'sendMessage', FINISH, CLAIM, 'getChatMember', 'sendMessage', FINISH, CLAIM]);
  assert.deepEqual(f.calls.find(call => call.method === 'getChatMember')?.body, { chat_id: GROUP, user_id: 42 });
  const links = { inline_keyboard: [[{ text: 'Dă feedback', url: 'https://t.me/RunLiftBot?start=feedback' }]] };
  assert.deepEqual(f.sends(), [
    {
      chat_id: GROUP,
      text: 'Salut! Vrem să aflăm cum te simți în grup și ce ți-ar plăcea să facem mai des. Răspunsurile la sondaj se salvează fără nume.',
      reply_markup: links,
      link_preview_options: { is_disabled: true },
    },
    {
      chat_id: 42,
      text: 'Salut! Ne-ar ajuta să știm cum te simți la antrenamente și ce ai vrea să facem mai des. Răspunsurile la sondaj se salvează fără nume.',
      reply_markup: links,
      link_preview_options: { is_disabled: true },
    },
  ]);
  assert.deepEqual(f.outcomes(), [
    { p_id: groupInvite.id, p_status: 'sent', p_result: 'telegram_accepted' },
    { p_id: privateInvite.id, p_status: 'sent', p_result: 'telegram_accepted' },
  ]);
});

test('never sends to a mismatched group, a private configured chat, or a member who left', async () => {
  for (const chat of [{ id: -900, type: 'supergroup' }, { id: Number(GROUP), type: 'private' }]) {
    const f = fixture([groupInvite], { chat });
    await createFeedbackInviteWorker()(GROUP);
    assert.deepEqual(f.sends(), []);
    assert.deepEqual(f.outcomes(), [{ p_id: groupInvite.id, p_status: 'failed', p_result: 'group_unavailable' }]);
  }

  const f = fixture([privateInvite], { memberStatus: 'left' });
  await createFeedbackInviteWorker()(GROUP);
  assert.deepEqual(f.sends(), []);
  assert.deepEqual(f.outcomes(), [{ p_id: privateInvite.id, p_status: 'failed', p_result: 'member_unavailable' }]);
});

test('sends personalized text verbatim to a verified private chat and keeps the anonymous survey link', async () => {
  const message = 'Salut, Ana!\nCum ți s-au părut <intervalele> de joi? https://example.test/antrenament';
  const f = fixture([{ ...privateInvite, message }, { ...groupInvite, message }]);
  await createFeedbackInviteWorker()(GROUP);

  assert.deepEqual(f.calls.find(call => call.method === CLAIM)?.body, { p_include_custom: true });
  assert.deepEqual(f.sends()[0], {
    chat_id: 42,
    text: message,
    reply_markup: { inline_keyboard: [[{ text: 'Dă feedback', url: 'https://t.me/RunLiftBot?start=feedback' }]] },
    link_preview_options: { is_disabled: true },
  });
  assert.equal(f.sends()[1]?.chat_id, GROUP);
  assert.notEqual(f.sends()[1]?.text, message);
});

test('rejects an unsafe Telegram bot username before starting delivery', async () => {
  const f = fixture([groupInvite], { username: 'RunLiftBot/other' });
  await createFeedbackInviteWorker()(GROUP);
  assert.deepEqual(f.sends(), []);
  assert.deepEqual(f.outcomes(), [{ p_id: groupInvite.id, p_status: 'failed', p_result: 'feedback_link_unavailable' }]);
});

test('distinguishes a Telegram refusal from a timeout, server error or malformed success', async () => {
  const replies = [
    { send: () => Response.json({ ok: false, error_code: 403 }, { status: 403 }), status: 'failed', result: 'telegram_rejected' },
    { send: () => { throw new DOMException('No production data', 'TimeoutError'); }, status: 'unconfirmed', result: 'delivery_unconfirmed' },
    { send: () => Response.json({ ok: false, error_code: 500 }, { status: 500 }), status: 'unconfirmed', result: 'delivery_unconfirmed' },
    { send: () => Response.json({ ok: true, result: {} }), status: 'unconfirmed', result: 'delivery_unconfirmed' },
  ];
  for (const { send, status, result } of replies) {
    const f = fixture([privateInvite], { send });
    const tick = createFeedbackInviteWorker();
    await tick(GROUP);
    await tick(GROUP);
    assert.equal(f.sends().length, 1);
    assert.deepEqual(f.outcomes(), [{ p_id: privateInvite.id, p_status: status, p_result: result }]);
  }
});

test('an unavailable queue makes no Telegram calls and a failed finish never repeats the claimed send', async () => {
  const missing = fixture([groupInvite], { missingSchema: true });
  const tick = createFeedbackInviteWorker();
  await tick(GROUP);
  assert.deepEqual(missing.calls.map(call => call.method), [CLAIM, CLAIM]);

  const f = fixture([groupInvite], { finishError: true });
  await tick(GROUP);
  await tick(GROUP);
  assert.equal(f.sends().length, 1);
  assert.equal(f.outcomes().length, 1);
});

test('the existing standard queue remains usable before the new SQL is applied', async () => {
  const f = fixture([privateInvite], { standardOnlySchema: true });
  await createFeedbackInviteWorker()(GROUP);
  assert.deepEqual(f.calls.filter(call => call.method === CLAIM).slice(0, 2).map(call => call.body), [
    { p_include_custom: true }, {},
  ]);
  assert.equal(f.sends().length, 1);
  assert.match(String(f.sends()[0].text), /fără nume/);
});

test('a tick has a bounded batch and declines another tick while its claim is pending', async () => {
  const { promise: gate, resolve } = Promise.withResolvers<void>();
  const queue = Array.from({ length: 8 }, (_, index) => ({ ...groupInvite, id: String(index) }));
  const f = fixture(queue, { claimGate: gate });
  const tick = createFeedbackInviteWorker();
  const first = tick(GROUP);
  await tick(GROUP);
  resolve();
  await first;
  assert.equal(f.sends().length, 5);
  await tick(GROUP);
  assert.equal(f.sends().length, queue.length);
});
