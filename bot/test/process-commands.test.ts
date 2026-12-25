import { afterEach, test } from "node:test";
import assert from "node:assert/strict";
import { processCommands } from "../src/jobs/process-commands.js";

process.env.SUPABASE_URL = "http://127.0.0.1:9";
process.env.SUPABASE_SERVICE_ROLE_KEY = "test-key";
process.env.TELEGRAM_BOT_TOKEN = "test-token";
process.env.TELEGRAM_GROUP_CHAT_ID = "-100";
process.env.TELEGRAM_ADMIN_CHAT_IDS = "7";
const originalFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = originalFetch; });

const message = { id: "a1", action: "send_message", member_id: null, telegram_user_id: null, payload: { html: "Mâine alergăm" } };

type Call = { method: string; path: string; body: Record<string, unknown> | null };

function stub(reply: (path: string, method: string, body: Record<string, unknown> | null) => unknown) {
  const calls: Call[] = [];
  globalThis.fetch = async (input, init) => {
    const path = new URL(String(input)).pathname.split("/").at(-1)!;
    const method = init?.method ?? "GET";
    const body = init?.body ? JSON.parse(String(init.body)) : null;
    calls.push({ method, path, body });
    const result = await reply(path, method, body);
    if (result instanceof Response) return result;
    return Response.json(result ?? { ok: true, result: { message_id: 1 } });
  };
  return calls;
}

const adminDms = (calls: Call[]) => calls.filter((c) => c.path === "sendMessage" && c.body?.chat_id === 7);

test("claimed commands run once each and finish through the claim", async () => {
  const pending = [{ ...message, status: "pending" }];
  const calls = stub((path, _method, body) => path === "bot_claim_actions" ? pending.splice(0, Number(body?.p_limit)) : undefined);
  await processCommands();
  assert.deepEqual(calls.find((c) => c.path === "sendMessage")?.body?.text, "Mâine alergăm");
  const finish = calls.filter((c) => c.path === "bot_finish_action");
  assert.deepEqual(finish.map((c) => c.body), [{ p_action: "a1", p_ok: true, p_result: "message sent" }]);
  assert.ok(!calls.some((c) => c.path === "bot_actions"));
});

test("a throw mid-drain leaves the later commands unclaimed, to run next tick", async () => {
  // Like the database: each claim takes at most p_limit unclaimed rows.
  const pending = [{ ...message, status: "pending" }, { ...message, id: "a2", payload: { html: "Poimâine" }, status: "pending" }];
  let timeout = true;
  const calls = stub((path, _method, body) => {
    if (path === "bot_claim_actions") return pending.splice(0, Number(body?.p_limit));
    if (path === "sendMessage" && body?.chat_id === "-100" && timeout) throw new Error("timeout");
  });
  await assert.rejects(processCommands(), /timeout/);
  assert.equal(pending.length, 1);

  timeout = false;
  await processCommands();
  const finish = calls.filter((c) => c.path === "bot_finish_action");
  assert.deepEqual(finish.map((c) => c.body?.p_action), ["a2"]);
});

test("a command expired as unconfirmed is not run again, only reported", async () => {
  const calls = stub((path) => path === "bot_claim_actions"
    ? [{ ...message, status: "failed", result: "neconfirmat" }] : undefined);
  await processCommands();
  assert.ok(!calls.some((c) => c.path === "sendMessage" && c.body?.chat_id === "-100"));
  assert.ok(!calls.some((c) => c.path === "bot_finish_action"));
  assert.equal(adminDms(calls).length, 1);
  assert.match(String(adminDms(calls)[0].body?.text), /send_message \(cod [0-9a-f]{8}\)/);
});

test("without the claim function the queue is read and saved as before", async () => {
  const calls = stub((path, method) => {
    if (path === "bot_claim_actions") return Response.json({ code: "PGRST202", message: "not found" }, { status: 404 });
    if (path === "bot_actions" && method === "GET") return [message];
    if (path === "bot_actions") return [];
  });
  await processCommands();
  assert.ok(calls.some((c) => c.path === "sendMessage" && c.body?.chat_id === "-100"));
  const saved = calls.find((c) => c.path === "bot_actions" && c.method === "PATCH");
  assert.equal(saved?.body?.status, "done");
  assert.ok(!calls.some((c) => c.path === "bot_finish_action"));
});

test("read errors log a code without raw text and alert once after three in a row", async (t) => {
  const log = t.mock.method(console, "error", () => {});
  let failing = true;
  const calls = stub((path) => {
    if (path !== "bot_claim_actions") return undefined;
    return failing ? Response.json({ code: "42501", message: "secret detail" }, { status: 403 }) : [];
  });

  await processCommands();
  const line = JSON.parse(String(log.mock.calls[0].arguments[0]));
  assert.equal(line.operation, "commands.read_queue");
  assert.equal(line.error_code, "42501");
  assert.ok(!String(log.mock.calls[0].arguments[0]).includes("secret detail"));
  assert.equal(adminDms(calls).length, 0);

  await processCommands();
  await processCommands();
  assert.equal(adminDms(calls).length, 1);
  assert.ok(!String(adminDms(calls)[0].body?.text).includes("secret detail"));
  await processCommands();
  assert.equal(adminDms(calls).length, 1);

  failing = false;
  await processCommands();
  failing = true;
  for (let i = 0; i < 3; i += 1) await processCommands();
  assert.equal(adminDms(calls).length, 2);
});

const kick = { id: "k1", action: "kick_member", member_id: "m1", telegram_user_id: 42, status: "pending" };

// One claimed kick row, handed out once; the settled result is what bot_finish_action receives.
function kickRun(payload: Record<string, unknown>, extra?: (path: string) => unknown) {
  const pending = [{ ...kick, payload }];
  return stub((path, _method, body) => {
    if (path === "bot_claim_actions") return pending.splice(0, Number(body?.p_limit));
    if (path === "inactivity_kick_result") return Response.json(null);
    if (path === "members") return { telegram_user_id: 42, is_admin: false };
    return extra?.(path);
  });
}
const kickFinish = (calls: Call[]) => calls.filter((c) => c.path === "bot_finish_action").map((c) => c.body);

test("a kick refused by the bot reaches the organizer as the Romanian text, verbatim", async () => {
  const calls = kickRun({ chat_id: "-999" });
  await processCommands();
  assert.deepEqual(kickFinish(calls), [{ p_action: "k1", p_ok: false, p_result: "Grupul s-a schimbat. Cere din nou scoaterea." }]);
  assert.ok(!calls.some((c) => c.path === "getChatMember" || c.path === "banChatMember"));
});

test("a technical kick failure reaches the organizer only as a code, never the Telegram text", async (t) => {
  t.mock.method(console, "error", () => {});
  const calls = kickRun({ chat_id: "-100" }, (path) => path === "getChatMember" ? { ok: false, description: "secret detail" } : undefined);
  await processCommands();
  const finish = kickFinish(calls);
  assert.equal(finish.length, 1);
  assert.equal(finish[0]?.p_ok, false);
  assert.match(String(finish[0]?.p_result), /^Scoaterea a eșuat \(cod [0-9a-f]{8}\)\.$/);
  assert.ok(!String(finish[0]?.p_result).includes("secret detail"));
  assert.ok(!calls.some((c) => c.path === "banChatMember"));
});
