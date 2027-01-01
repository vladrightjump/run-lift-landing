import assert from "node:assert/strict";
import { after, before, mock, test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import express from "express";
import cron from "node-cron";

// Ticul adevărat din index.ts, cu ceasul, rețeaua, cronul și portul simulate.
// Ceasul merge doar înainte: fiecare test continuă de unde a rămas cel dinainte.
const at = (time: string) => Date.parse(`2026-12-21T${time}+02:00`);
const realFetch = globalThis.fetch;

let webhookChecks = 0;
let silenceChecks = 0;
// O citire de setări pusă aici ține ticul pe loc până când testul îi dă drumul.
const holds: Promise<void>[] = [];
let tick: () => Promise<void>;

const CONFIG = {
  updated_at: "2026-12-01T00:00:00Z", enabled: true,
  poll_days: [0, 1, 2, 3, 4, 5, 6], poll_time: "00:00", summary_days: [], summary_time: "23:59",
  auto_reminder_enabled: false,
};

const fakeFetch: typeof fetch = async (input, init) => {
  const url = decodeURIComponent(String(input instanceof Request ? input.url : input));
  if (url.includes("api.telegram.org")) {
    if (url.endsWith("/getWebhookInfo")) webhookChecks += 1;
    return Response.json({ ok: true, result: { url: "", pending_update_count: 0 } });
  }
  if (url.includes("/bot_config")) {
    await holds.shift();
    const single = new Headers(init?.headers).get("accept")?.includes("object");
    return Response.json(single ? CONFIG : [CONFIG]);
  }
  if (url.includes("select=id,session_date,status,poll_message_id&session_date=in.")) silenceChecks += 1;
  return Response.json(url.includes("/rpc/") ? null : []);
};

before(async () => {
  Object.assign(process.env, {
    BOT_SCHEDULER: "on", BOT_MONITOR_TOKEN: "", PUBLIC_URL: "",
    SUPABASE_URL: "http://supabase.invalid", SUPABASE_SERVICE_ROLE_KEY: "test-fara-cheie",
    TELEGRAM_BOT_TOKEN: "fake-token", TELEGRAM_ADMIN_CHAT_IDS: "17", TELEGRAM_GROUP_CHAT_ID: "",
  });
  for (const method of ["log", "warn", "error"] as const) mock.method(console, method, () => {});
  globalThis.fetch = fakeFetch;
  mock.method(express.application, "listen", () => {});
  mock.method(cron, "schedule", (_expression: string, work: () => Promise<void>) => { tick = work; });
  mock.timers.enable({ apis: ["Date"], now: at("12:03:00") });
  await import("../src/index.js");
});

after(() => {
  mock.timers.reset();
  mock.restoreAll();
  globalThis.fetch = realFetch;
});

const startAt = (time: string) => {
  mock.timers.setTime(at(time));
  return tick();
};

function holdNextTick(): () => void {
  let release = () => {};
  holds.push(new Promise<void>((resolve) => { release = resolve; }));
  return release;
}

// Verificările pornesc fără să fie așteptate de tic.
async function ran(): Promise<[webhook: number, silence: number]> {
  await sleep(50);
  const counts: [number, number] = [webhookChecks, silenceChecks];
  webhookChecks = 0;
  silenceChecks = 0;
  return counts;
}

test("un bot pornit la mijlocul intervalului așteaptă minutul rotund", async () => {
  await startAt("12:04:00");
  assert.deepEqual(await ran(), [0, 0]);
});

test("fiecare interval de 10 minute rulează o dată fiecare verificare", async () => {
  for (let minute = 10; minute < 20; minute++) await startAt(`12:${minute}:00`);
  assert.deepEqual(await ran(), [1, 1]);
});

test("un tic care ajunge la verificări după un minut le rulează totuși", async () => {
  const release = holdNextTick();
  const slow = startAt("12:20:00");
  mock.timers.setTime(at("12:21:05"));
  release();
  await slow;
  assert.deepEqual(await ran(), [1, 1]);
});

test("un tic lent de dinainte de minutul rotund nu le dublează", async () => {
  const release = holdNextTick();
  const slow = startAt("12:29:00");
  mock.timers.setTime(at("12:30:02"));
  release();
  await slow;
  // Ticul lent aparține intervalului în care a pornit, deci nu-l ia pe cel de la 12:30.
  assert.deepEqual(await ran(), [0, 0]);
  await startAt("12:30:03");
  assert.deepEqual(await ran(), [1, 1]);
});

test("două ticuri suprapuse din același interval le rulează o singură dată", async () => {
  const release = holdNextTick();
  const slow = startAt("12:40:00");
  await startAt("12:41:00");
  release();
  await slow;
  assert.deepEqual(await ran(), [1, 1]);
});

test("două ticuri suprapuse din intervale diferite le rulează pe amândouă", async () => {
  const release = holdNextTick();
  const slow = startAt("12:49:00");
  await startAt("12:50:00");
  release();
  await slow;
  await startAt("13:00:00");
  assert.deepEqual(await ran(), [2, 2]);
});

test("repornit la mijlocul intervalului, comutatorul general lasă verificările pe minutul rotund", async () => {
  CONFIG.enabled = false;
  await startAt("13:10:00");
  CONFIG.enabled = true;
  await startAt("13:13:00");
  assert.deepEqual(await ran(), [0, 0]);
  await startAt("13:20:00");
  assert.deepEqual(await ran(), [1, 1]);
});

test("dacă ticul din minutul rotund lipsește, intervalul îl ia următorul", async () => {
  await startAt("13:31:00");
  await startAt("13:32:00");
  assert.deepEqual(await ran(), [1, 1]);
});

test("cu comutatorul general oprit, un tic lent nu consumă intervalul următor", async () => {
  CONFIG.enabled = false;
  const release = holdNextTick();
  const slow = startAt("13:39:00");
  mock.timers.setTime(at("13:40:02"));
  release();
  await slow;
  CONFIG.enabled = true;
  await startAt("13:41:00");
  assert.deepEqual(await ran(), [1, 1]);
});
