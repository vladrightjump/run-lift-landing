import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { handleUpdate } from '../src/webhook.js';
import { syncMemberships } from '../src/lib/membership.js';

process.env.SUPABASE_URL = 'http://127.0.0.1:9';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-no-key';
process.env.TELEGRAM_GROUP_CHAT_ID = '-100';
process.env.TELEGRAM_BOT_TOKEN = 'test-no-token';
const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

test('membership webhook writes the configured group only, with the event timestamp', async () => {
  const writes: Record<string, unknown>[] = [];
  globalThis.fetch = async (_, init) => {
    writes.push(JSON.parse(String(init?.body)));
    return new Response('null', { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
  const member = { chat: { id: -100, type: 'supergroup' }, date: 1791446400,
    new_chat_member: { status: 'left' as const, user: { id: 1234 } } };
  assert.equal(await handleUpdate({ chat_member: { ...member, chat: { ...member.chat, id: -999 } } }), true);
  assert.equal(writes.length, 0);
  assert.equal(await handleUpdate({ chat_member: member }), true);
  assert.equal(writes[0].p_state, 'left');
  assert.equal(writes[0].p_observed_at, new Date(member.date * 1000).toISOString());
  assert.equal(writes[0].p_chat_id, '-100');
});
test('failed membership checks schedule retries without fabricating a departure', async () => {
  const calls: string[] = [];
  globalThis.fetch = async (url) => {
    const u = String(url); calls.push(u);
    const result = u.includes('telegram_membership_candidates') ? [{ telegram_user_id: 1234 }]
      : u.includes('getChatMember') ? { ok: false, error_code: 403, description: 'Forbidden' } : null;
    return new Response(JSON.stringify(result), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
  await syncMemberships();
  assert.ok(calls.some((url) => url.includes('telegram_membership_retry')));
  assert.ok(!calls.some((url) => url.includes('record_telegram_membership')));
});

test('a join seen in both update formats is saved by Telegram ID and gets one private profile link', async () => {
  const writes: Record<string, unknown>[] = [];
  const messages: Record<string, unknown>[] = [];
  const claims = new Set<number>();
  globalThis.fetch = async (url, init) => {
    const name = new URL(String(url)).pathname.split('/').pop();
    const body = JSON.parse(String(init?.body ?? '{}'));
    let result: unknown = null;
    if (name === 'record_telegram_membership') writes.push(body);
    else if (name === 'claim_telegram_profile_welcome') {
      result = !claims.has(body.p_user_id);
      claims.add(body.p_user_id);
    } else if (name === 'getMe') result = { ok: true, result: { username: 'RunliftFixtureBot' } };
    else if (name === 'sendMessage') {
      messages.push(body);
      result = { ok: true, result: { message_id: 42 } };
    }
    return Response.json(result);
  };
  const chat = { id: -100, type: 'supergroup' };
  const user = { id: 560, first_name: 'Ana', last_name: 'Exemplu', username: 'ana_fixture' };
  const date = 1791446400;
  assert.equal(await handleUpdate({ chat_member: { chat, date,
    old_chat_member: { status: 'left', user }, new_chat_member: { status: 'member', user },
  } }), true);
  assert.equal(await handleUpdate({ message: { chat, date, new_chat_members: [user, { id: 561, is_bot: true }] } }), true);
  assert.deepEqual(writes.map(w => [w.p_user_id, w.p_state, w.p_username]),
    [[560, 'in_group', 'ana_fixture'], [560, 'in_group', 'ana_fixture']]);
  assert.equal(Date.parse(String(writes[1].p_observed_at)), Date.parse(String(writes[0].p_observed_at)) - 1);
  assert.equal(messages.length, 1);
  assert.equal(messages[0].chat_id, -100);
  assert.match(JSON.stringify(messages[0]), /https:\/\/t\.me\/RunliftFixtureBot\?start=profil/);
  assert.doesNotMatch(String(messages[0].text), /Exemplu/);
});

test('an explicit Telegram rate limit permits a safe retry of the welcome', async () => {
  let sends = 0;
  let claimed = false;
  globalThis.fetch = async (url) => {
    const name = new URL(String(url)).pathname.split('/').pop();
    if (name === 'getMe') return Response.json({ ok: true, result: { username: 'RunliftFixtureBot' } });
    if (name === 'claim_telegram_profile_welcome') {
      const result = !claimed;
      claimed = true;
      return Response.json(result);
    }
    if (name === 'release_telegram_profile_welcome') claimed = false;
    if (name === 'sendMessage') {
      if (++sends === 1) return Response.json({ ok: false, error_code: 429 }, { status: 429 });
      return Response.json({ ok: true, result: { message_id: 42 } });
    }
    return Response.json(null);
  };
  const join = { message: { chat: { id: -100, type: 'supergroup' }, date: 1791446400, new_chat_members: [{ id: 563 }] } };
  assert.equal(await handleUpdate(join), false);
  assert.equal(await handleUpdate(join), true);
  assert.equal(await handleUpdate(join), true);
  assert.equal(sends, 2);
});

test('a failed join-message write tells Telegram to retry', async () => {
  globalThis.fetch = async () => Response.json({ code: 'XX000' }, { status: 500 });
  assert.equal(await handleUpdate({ message: {
    chat: { id: -100, type: 'supergroup' }, date: 1791446400, new_chat_members: [{ id: 562 }],
  } }), false);
});
