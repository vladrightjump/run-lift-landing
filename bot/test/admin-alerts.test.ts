import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { alertAdmins } from "../src/lib/notify.js";
import { createSilenceCheck } from "../src/lib/silence-alert.js";
import { createFrequentWebhookCheck } from "../src/lib/webhook-health.js";

// Verificările de 10 minute cu alertAdmins cel adevărat; doar rețeaua e simulată.
type Outcome =
  | "delivered" | "refused" | "server error" | "answer lost" | "never sent"
  | "connect timed out" | "open connection timed out" | "open connection unreachable";

const realFetch = globalThis.fetch;
const realError = console.error;
const realIds = process.env.TELEGRAM_ADMIN_CHAT_IDS;
const realToken = process.env.TELEGRAM_BOT_TOKEN;
let outcomes: Record<number, Outcome> = {};
let tried: number[] = [];

// Forma erorilor din fetch pe Node 24: syscall spune în ce moment a căzut conexiunea.
const failure = (code: string, syscall?: string) => Object.assign(new Error(code), { code, syscall });
const transport = (cause: Error) => new TypeError("fetch failed", { cause });
// Toate adresele încercate (IPv4 și IPv6) au expirat la conectare.
const connectTimedOut = () => Object.assign(
  new AggregateError([failure("ETIMEDOUT", "connect"), failure("ENETUNREACH", "connect")]),
  { code: "ETIMEDOUT" },
);
const FAILURES: Partial<Record<Outcome, () => Error>> = {
  "answer lost": () => failure("ECONNRESET", "read"),
  "never sent": () => failure("ENOTFOUND", "getaddrinfo"),
  "connect timed out": connectTimedOut,
  "open connection timed out": () => failure("ETIMEDOUT", "read"),
  "open connection unreachable": () => failure("EHOSTUNREACH", "read"),
};

beforeEach(() => {
  process.env.TELEGRAM_ADMIN_CHAT_IDS = "17,18";
  process.env.TELEGRAM_BOT_TOKEN = "fake-token";
  console.error = () => {};
  tried = [];
  globalThis.fetch = async (_, init) => {
    const { chat_id: id } = JSON.parse(String(init?.body)) as { chat_id: number };
    tried.push(id);
    const outcome = outcomes[id];
    const failed = FAILURES[outcome];
    if (failed) throw transport(failed());
    if (outcome === "delivered") return Response.json({ ok: true, result: { message_id: 1 } });
    const status = outcome === "server error" ? 500 : 403;
    return Response.json({ ok: false, error_code: status }, { status });
  };
});

afterEach(() => {
  globalThis.fetch = realFetch;
  console.error = realError;
  process.env.TELEGRAM_ADMIN_CHAT_IDS = realIds;
  process.env.TELEGRAM_BOT_TOKEN = realToken;
});

const both = (outcome: Outcome) => ({ 17: outcome, 18: outcome });
// Luni, 21 decembrie 2026, la Chișinău (UTC+2).
const at = (hhmm: string) => Date.parse(`2026-12-21T${hhmm}:00+02:00`);

function webhookCheck() {
  return createFrequentWebhookCheck({
    expectedUrl: "https://bot.example/telegram/webhook",
    read: async () => ({ ok: true, result: { url: "https://old.example/telegram/webhook", pending_update_count: 0 } }),
    alert: alertAdmins,
  });
}

function silenceCheck() {
  const check = createSilenceCheck({
    startedAt: at("08:00"),
    lastUpdateAt: () => null,
    readSessions: async () => [{ session_date: "2026-12-22", poll_message_id: 77 }],
    alert: alertAdmins,
  });
  return (now: number) => check(now, [1], "11:40");
}

const checks = { webhook: webhookCheck, silence: silenceCheck };

// Trei verificări la 10 minute, cu problema prezentă; întoarce câte mesaje au plecat la fiecare.
async function run(check: (now: number) => Promise<void>, ...rounds: Record<number, Outcome>[]): Promise<number[]> {
  const sends: number[] = [];
  for (const [i, round] of rounds.entries()) {
    outcomes = round;
    const before = tried.length;
    await check(at("14:40") + i * 10 * 60_000);
    sends.push(tried.length - before);
  }
  return sends;
}

for (const [name, create] of Object.entries(checks)) {
  test(`${name}: o alertă refuzată pentru toți pleacă din nou la verificarea următoare, până ajunge`, async () => {
    assert.deepEqual(await run(create(), both("refused"), both("refused"), both("delivered"), both("delivered")), [2, 2, 2, 0]);
  });

  test(`${name}: o alertă care n-a ieșit din bot pleacă din nou`, async () => {
    assert.deepEqual(await run(create(), both("never sent"), both("delivered"), both("delivered")), [2, 2, 0]);
  });

  test(`${name}: conectarea expirată pe toate adresele înseamnă că n-a ieșit din bot`, async () => {
    assert.deepEqual(await run(create(), both("connect timed out"), both("delivered"), both("delivered")), [2, 2, 0]);
  });

  test(`${name}: o cădere pe o conexiune deschisă contează ca alertă dată`, async () => {
    assert.deepEqual(await run(create(), both("open connection timed out"), both("delivered")), [2, 0]);
    assert.deepEqual(await run(create(), both("open connection unreachable"), both("delivered")), [2, 0]);
  });

  test(`${name}: un 5xx de la Telegram contează ca alertă dată`, async () => {
    assert.deepEqual(await run(create(), both("server error"), both("delivered")), [2, 0]);
  });

  test(`${name}: dacă a primit-o un organizator, nimeni nu o primește a doua oară`, async () => {
    assert.deepEqual(await run(create(), { 17: "refused", 18: "delivered" }, both("delivered")), [2, 0]);
    assert.deepEqual(await run(create(), { 17: "never sent", 18: "delivered" }, both("delivered")), [2, 0]);
  });

  test(`${name}: un răspuns pierdut contează ca alertă dată`, async () => {
    assert.deepEqual(await run(create(), both("answer lost"), both("delivered")), [2, 0]);
    assert.deepEqual(await run(create(), { 17: "answer lost", 18: "refused" }, both("delivered")), [2, 0]);
  });

  test(`${name}: o verificare pornită cât alerta e pe drum nu o mai trimite o dată`, async () => {
    const check = create();
    outcomes = both("delivered");
    await Promise.all([check(at("14:40")), check(at("14:50"))]);
    assert.equal(tried.length, 2);
  });
}

test("fără organizatori setați, alerta nu contează ca dată", async () => {
  process.env.TELEGRAM_ADMIN_CHAT_IDS = "";
  assert.equal(await alertAdmins("probă"), false);
});
