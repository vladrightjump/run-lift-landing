import { afterEach, beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";
import { answerCallbackQuery, getMe } from "../src/lib/telegram.js";

process.env.TELEGRAM_BOT_TOKEN = "test-token";
const originalFetch = globalThis.fetch;

beforeEach(() => { mock.timers.enable({ apis: ["setTimeout"] }); });
afterEach(() => {
  globalThis.fetch = originalFetch;
  mock.timers.reset();
});

const limited = (retryAfter: number) =>
  Response.json({ ok: false, error_code: 429, description: "Too Many Requests", parameters: { retry_after: retryAfter } }, { status: 429 });

// Replies in order (the last one repeats) and records the signal of each request.
function stub(...replies: Response[]) {
  const signals: (AbortSignal | null | undefined)[] = [];
  globalThis.fetch = async (_input, init) => {
    signals.push(init?.signal);
    return replies[Math.min(signals.length - 1, replies.length - 1)].clone();
  };
  return signals;
}

const settle = () => new Promise<void>((resolve) => setImmediate(resolve));

test("waits the retry_after seconds, then returns the retried success", async () => {
  const signals = stub(limited(1), Response.json({ ok: true, result: { id: 1 } }));
  const pending = getMe();
  await settle();
  assert.equal(signals.length, 1);
  mock.timers.tick(999);
  await settle();
  assert.equal(signals.length, 1);
  mock.timers.tick(1);
  assert.deepEqual(await pending, { ok: true, result: { id: 1 } });
  assert.equal(signals.length, 2);
});

test("a retry without a caller signal gets a fresh timeout", async () => {
  const signals = stub(limited(10), Response.json({ ok: true }));
  const pending = getMe();
  await settle();
  mock.timers.tick(10_000);
  assert.deepEqual(await pending, { ok: true });
  assert.equal(signals.length, 2);
  assert.notEqual(signals[0], signals[1]);
  assert.equal(signals[1]?.aborted, false);
});

test("gives up after two retries and returns the 429", async () => {
  const signals = stub(limited(1));
  const pending = getMe();
  for (let i = 0; i < 2; i++) { await settle(); mock.timers.tick(1000); }
  const reply = await pending;
  assert.equal(reply.error_code, 429);
  assert.equal(signals.length, 3);
});

test("does not resend when Telegram asks for more than 10 seconds", async () => {
  const signals = stub(limited(30));
  const reply = await getMe();
  assert.equal(reply.error_code, 429);
  assert.equal(signals.length, 1);
});

test("does not resend once the caller's signal ends before the wait", async () => {
  const signals = stub(limited(5));
  const controller = new AbortController();
  setTimeout(() => controller.abort(), 2000);
  const pending = answerCallbackQuery("id", undefined, controller.signal);
  await settle();
  mock.timers.tick(2000);
  assert.equal((await pending).error_code, 429);
  assert.equal(signals.length, 1);
});

test("returns other errors immediately", async () => {
  const signals = stub(Response.json({ ok: false, error_code: 400, description: "Bad Request" }, { status: 400 }));
  assert.equal((await getMe()).error_code, 400);
  assert.equal(signals.length, 1);
});

test("an invalid response still throws a SyntaxError", async () => {
  stub(new Response("not json", { status: 502 }));
  await assert.rejects(getMe(), SyntaxError);
});
