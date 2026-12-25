import assert from "node:assert/strict";
import { afterEach, test, type TestContext } from "node:test";
import { organizerSafely, updateClaim } from "../src/organizer-safely.js";
import { handleUpdate } from "../src/webhook.js";
import { sendMessage } from "../src/lib/telegram.js";

process.env.SUPABASE_URL = "http://127.0.0.1:9";
process.env.SUPABASE_SERVICE_ROLE_KEY = "test-key";
process.env.TELEGRAM_ADMIN_CHAT_IDS = "7";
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
  await organizerSafely(7, async () => true, async () => {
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

// A database that remembers the seen updates across deliveries, like the real
// table does across restarts. `claim` answers the insert instead, when given.
function seenUpdates(claim?: () => Response) {
  process.env.TELEGRAM_BOT_TOKEN = "fake-token";
  const seen = new Set<number>();
  const inserts: number[] = [];
  const sent: string[] = [];
  globalThis.fetch = async (input, init) => {
    const url = new URL(String(input));
    const path = url.pathname.split("/").at(-1)!;
    const body = JSON.parse(String(init?.body ?? "null"));
    if (path === "sendMessage") {
      sent.push(body.text);
      return Response.json({ ok: true, result: { message_id: 1 } });
    }
    if (path === "bot_seen_updates" && init?.method === "POST") {
      inserts.push(body.update_id);
      if (claim) return claim();
      if (seen.has(body.update_id)) {
        return Response.json({ code: "23505", message: "duplicate key" }, { status: 409 });
      }
      seen.add(body.update_id);
      return new Response(null, { status: 201 });
    }
    if (url.hostname === "api.telegram.org") return Response.json({ ok: true });
    return Response.json(null);
  };
  return { inserts, sent };
}

// One delivery of an update: a fresh handle, as after a restart.
async function deliver(updateId: number | undefined, fromId: number, runs: string[], calls = 1) {
  const claim = updateClaim(updateId, fromId);
  for (let i = 0; i < calls; i++) {
    await organizerSafely(fromId, claim, async () => { runs.push(`${updateId}:${i}`); });
  }
}

test("an organizer update delivered twice runs once and answers once", async () => {
  const { inserts, sent } = seenUpdates();
  const confirm = async () => {
    const claim = updateClaim(41, 7);
    await organizerSafely(7, claim, async () => { await sendMessage(7, "Gata: antrenamentul e anulat."); });
  };
  await confirm();
  await confirm();
  assert.deepEqual(sent, ["Gata: antrenamentul e anulat."]);
  assert.deepEqual(inserts, [41, 41]);
});

test("the calls of one update share a single claim: all run first, none on redelivery", async () => {
  const { inserts } = seenUpdates();
  const runs: string[] = [];
  await deliver(50, 7, runs, 3);
  assert.deepEqual(runs, ["50:0", "50:1", "50:2"]);
  await deliver(50, 7, runs, 3);
  assert.deepEqual(runs, ["50:0", "50:1", "50:2"]);
  assert.deepEqual(inserts, [50, 50]);
});

test("a member's update is never claimed", async () => {
  const { inserts } = seenUpdates();
  const runs: string[] = [];
  await deliver(60, 8, runs, 3);
  await deliver(60, 8, runs, 3);
  assert.equal(runs.length, 6);
  assert.deepEqual(inserts, []);
});

test("two different updates both run", async () => {
  seenUpdates();
  const runs: string[] = [];
  await deliver(70, 7, runs);
  await deliver(71, 7, runs);
  assert.deepEqual(runs, ["70:0", "71:0"]);
});

for (const code of ["42P01", "PGRST205"]) {
  test(`a missing table (${code}) runs the update as before, without an error`, async () => {
    const { sent } = seenUpdates(() => Response.json({ code, message: "missing" }, { status: 404 }));
    const runs: string[] = [];
    await deliver(80, 7, runs, 3);
    await deliver(80, 7, runs);
    assert.equal(runs.length, 4);
    assert.deepEqual(sent, []);
  });
}

test("an update without update_id runs without a claim", async () => {
  const { inserts } = seenUpdates();
  const runs: string[] = [];
  await deliver(undefined, 7, runs);
  await deliver(undefined, 7, runs);
  assert.equal(runs.length, 2);
  assert.deepEqual(inserts, []);
});

test("a failed claim runs nothing and answers once with a code", async (t) => {
  const { sent } = seenUpdates(() => { throw new TypeError("fetch failed"); });
  const log = t.mock.method(console, "error", () => {});
  const runs: string[] = [];
  await deliver(90, 7, runs, 3);
  log.mock.restore();
  assert.deepEqual(runs, []);
  assert.equal(sent.length, 1);
  assert.match(sent[0], /Nu s-a putut face acum \(cod [a-z0-9]{6,8}\)/);
});

test("an organizer's private command runs on the first delivery and not on the second", async (t) => {
  const { inserts, sent } = seenUpdates();
  t.mock.method(console, "error", () => {});
  const update = {
    update_id: 100,
    message: { message_id: 3, date: 1791446400, from: { id: 7, first_name: "Vlad" },
      chat: { id: 7, type: "private" }, text: "/ajutor" },
  };
  assert.equal(await handleUpdate(update), true);
  assert.equal(sent.length, 1);
  assert.match(sent[0], /Confirmă/);
  assert.equal(await handleUpdate(update), true);
  assert.equal(sent.length, 1);
  assert.deepEqual(inserts, [100, 100]);
});

test("an organizer's text redelivered after a failure outside the claim still gets its answer", async (t) => {
  const { inserts, sent } = seenUpdates();
  t.mock.method(console, "error", () => {});
  const seenFetch = globalThis.fetch;
  let membersDown = true;
  globalThis.fetch = async (input, init) => {
    if (membersDown && new URL(String(input)).pathname.endsWith("/members")) {
      membersDown = false;
      return Response.json({ code: "XX000", message: "down" }, { status: 400 });
    }
    return seenFetch(input, init);
  };
  const update = {
    update_id: 110,
    message: { message_id: 4, date: 1791446400, from: { id: 7, first_name: "Vlad" },
      chat: { id: 7, type: "private" }, text: "/start" },
  };
  assert.equal(await handleUpdate(update), false);
  assert.equal(await handleUpdate(update), true);
  assert.ok(sent.some((text) => /Ca organizator/.test(text)));
  assert.deepEqual(inserts, [110, 110]);
});

test("an organizer's answer whose draft cannot be read is reported once with a code, not retried", async (t) => {
  const { sent } = seenUpdates();
  t.mock.method(console, "error", () => {});
  const seenFetch = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    if (new URL(String(input)).pathname.endsWith("/trial_config")) {
      return Response.json({ code: "XX000", message: "secret down" }, { status: 500 });
    }
    return seenFetch(input, init);
  };
  const update = {
    update_id: 120,
    message: { message_id: 5, date: 1791446400, from: { id: 7, first_name: "Vlad" },
      chat: { id: 7, type: "private" }, text: "Da, poți veni sâmbătă" },
  };
  assert.equal(await handleUpdate(update), true);
  assert.equal(sent.length, 1);
  assert.match(sent[0], /Nu s-a putut face acum \(cod [a-z0-9]{6,8}\)/);
  assert.doesNotMatch(sent[0], /secret/);
});
