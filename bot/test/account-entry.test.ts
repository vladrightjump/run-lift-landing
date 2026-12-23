import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { handleUpdate } from '../src/webhook.js';

process.env.SUPABASE_URL = 'https://supabase.test';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test';
process.env.TELEGRAM_GROUP_CHAT_ID = '-100';
process.env.TELEGRAM_BOT_TOKEN = 'test';
const original = { fetch: globalThis.fetch, log: console.log, warn: console.warn, error: console.error };
afterEach(() => { globalThis.fetch = original.fetch; Object.assign(console, { log: original.log, warn: original.warn, error: original.error }); });

const code = 'c'.repeat(32);
function fixture({ status = 'member', telegramDown = false, entry = { status: 'ready', code } as object, databaseDown = false, savedByUsername = false } = {}) {
  const calls: { method: string; body: any }[] = [];
  const logs: string[] = [];
  for (const level of ['log', 'warn', 'error'] as const) console[level] = (...args: unknown[]) => { logs.push(args.join(' ')); };
  globalThis.fetch = async (url, init) => {
    const method = String(url).split('?')[0].split('/').at(-1)!;
    const body = JSON.parse(String(init?.body ?? 'null'));
    calls.push({ method, body });
    if (method === 'members' && init?.method === 'GET') {
      const query = new URL(String(url)).searchParams;
      return Response.json(savedByUsername && query.get('telegram_username') === 'ilike.ana\\_pop' ? { id: 'm1' } : null);
    }
    switch (method) {
      case 'getChatMember':
        if (telegramDown) throw new Error('down');
        return Response.json({ ok: true, result: { user: { id: 5, first_name: 'Ana' }, status } });
      case 'issue_member_entry':
        return databaseDown ? Response.json({ message: 'down' }, { status: 500 }) : Response.json(entry);
      case 'link_member_account': return Response.json({ status: 'confirm', email: 'an***@example.com' });
      case 'sendMessage': return Response.json({ ok: true, result: { message_id: 1 } });
      case 'answerCallbackQuery': return Response.json({ ok: true });
      default: return Response.json(null);
    }
  };
  const from = { id: 5, first_name: 'Ana', last_name: 'Pop', username: 'ana_pop' };
  return {
    logs,
    of: (name: string) => calls.filter((c) => c.method === name && (name !== 'members' || c.body)).map((c) => c.body),
    text: (text: string, chat = { id: 5, type: 'private' }) => handleUpdate({ message: { message_id: 1, chat, from, text } } as never),
    tap: (chat = { id: 5, type: 'private' }) => handleUpdate({ callback_query: { id: 'q', from, data: 'ct:open', message: { message_id: 1, chat } } }),
  };
}

for (const [name, act] of [
  ['/cont', (f: ReturnType<typeof fixture>) => f.text('/cont')],
  ['the group post', (f: ReturnType<typeof fixture>) => f.text('/start cont')],
  ['the /eu button', (f: ReturnType<typeof fixture>) => f.tap()],
] as const) {
  test(`${name} sends one private message with the personal link only in the button`, async () => {
    const f = fixture();
    assert.equal(await act(f), true);
    const sent = f.of('sendMessage');
    assert.equal(sent.length, 1);
    assert.equal(sent[0].chat_id, 5);
    assert.deepEqual(sent[0].reply_markup.inline_keyboard, [[{ text: 'Deschide contul meu', url: `https://parktraining.fit/cont#intra=${code}` }]]);
    assert.doesNotMatch(sent[0].text, /intra=/);
    assert.equal(f.of('record_telegram_membership')[0].p_state, 'in_group');
    // The new record, if any, keeps training messages off and never overwrites a choice.
    assert.deepEqual(f.of('members').map((m) => m.bot_dm_enabled), [false]);
    assert.ok(!f.logs.join('\n').includes(code));
  });
}

for (const text of ['/eveniment', '/start eveniment']) {
  test(`${text} sends the personal link that continues to the registration form`, async () => {
    const f = fixture();
    await f.text(text);
    assert.deepEqual(f.of('sendMessage')[0].reply_markup.inline_keyboard,
      [[{ text: 'Înscrie-mă la eveniment', url: `https://parktraining.fit/cont?eveniment#intra=${code}` }]]);
    const former = fixture({ status: 'left', entry: { status: 'not_member' } });
    await former.text(text);
    assert.match(former.of('sendMessage')[0].text, /parktraining\.fit\/inscriere/);
  });
}

test('a record saved with only the username gets the Telegram ID instead of a duplicate', async () => {
  const f = fixture({ savedByUsername: true });
  await f.text('/cont');
  assert.deepEqual(f.of('members'), [{ telegram_user_id: 5 }]);
  assert.equal(f.of('sendMessage').length, 1);
});

test('a former member without an account gets an explanation, no link and no member record', async () => {
  const f = fixture({ status: 'left', entry: { status: 'not_member' } });
  await f.text('/cont');
  assert.match(f.of('sendMessage')[0].text, /membrii actuali/);
  assert.equal(f.of('sendMessage')[0].reply_markup, undefined);
  assert.equal(f.of('members').length, 0);
});

test('in a group chat nobody gets a link', async () => {
  const f = fixture();
  const group = { id: -100, type: 'supergroup' };
  await f.text('/cont', group);
  await f.tap(group);
  assert.equal(f.of('issue_member_entry').length, 0);
});

test('the link from the site still reaches its own flow', async () => {
  const f = fixture();
  await f.text(`/start cont_${'a'.repeat(32)}`);
  assert.equal(f.of('link_member_account').length, 1);
  assert.equal(f.of('issue_member_entry').length, 0);
});

test('when Telegram does not answer, the recorded membership decides', async () => {
  const f = fixture({ telegramDown: true });
  await f.text('/cont');
  assert.equal(f.of('issue_member_entry').length, 1);
  assert.equal(f.of('members').length, 0);
  assert.match(f.of('sendMessage')[0].reply_markup.inline_keyboard[0][0].url, /#intra=/);
});

test('a database error asks to try again and sends no link', async () => {
  const f = fixture({ databaseDown: true });
  assert.equal(await f.text('/cont'), true);
  assert.match(f.of('sendMessage')[0].text, /Încearcă din nou/);
  assert.equal(f.of('sendMessage')[0].reply_markup, undefined);
});
