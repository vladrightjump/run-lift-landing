import assert from "node:assert/strict";
import { afterEach, test, type TestContext } from "node:test";
import { organizerSafely } from "../src/organizer-safely.js";

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

// Runs one failing organizer action; returns the DM text and the log line.
async function failOnce(t: TestContext) {
  process.env.TELEGRAM_BOT_TOKEN = "fake-token";
  const sent: string[] = [];
  globalThis.fetch = async (_, init) => {
    sent.push(JSON.parse(String(init?.body)).text);
    return Response.json({ ok: true, result: { message_id: 1 } });
  };
  const log = t.mock.method(console, "error", () => {});
  await organizerSafely(7, async () => {
    throw Object.assign(new Error('duplicate key value violates "secret_row" for Ion Popescu'), { code: "23505" });
  });
  const line = String(log.mock.calls.at(-1)?.arguments[0]);
  log.mock.restore();
  return { text: sent[0], line };
}

test("a database failure in an organizer action answers with a code, never the error text", async (t) => {
  const { text, line } = await failOnce(t);
  assert.match(text, /Nu s-a putut face acum \(cod [a-z0-9]{6,8}\)/);
  assert.doesNotMatch(text, /secret|Popescu|duplicate/);
  const ref = /cod ([a-z0-9]+)/.exec(text)![1];
  const event = JSON.parse(line);
  assert.equal(event.ref, ref);
  assert.equal(event.error_category, "database");
  assert.doesNotMatch(line, /secret|Popescu|duplicate/);
});

test("two failures get different codes", async (t) => {
  const first = await failOnce(t);
  const second = await failOnce(t);
  assert.notEqual(JSON.parse(first.line).ref, JSON.parse(second.line).ref);
});
