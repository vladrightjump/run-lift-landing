import assert from "node:assert/strict";
import { after, before, beforeEach, mock, test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import express from "express";
import cron from "node-cron";

// Ultima citire a zilei și a setărilor, prin ticul adevărat din index.ts. Ceasul
// merge doar înainte: fiecare test folosește o zi de după cel dinainte.
const at = (day: string, time: string) => Date.parse(`${day}T${time}+02:00`);
const realFetch = globalThis.fetch;

const config = {
  updated_at: "2026-12-01T00:00:00Z", enabled: true,
  poll_days: [] as number[], poll_time: "00:00", summary_days: [] as number[], summary_time: "00:00",
  auto_reminder_enabled: true,
};
let dayDown = false;
let refused = false;
let broken = false;
const trainings = new Map<string, string>();
const sent: { chat: string; text: string }[] = [];
let tick: () => Promise<void>;
// Citirile antrenamentului zilei rămân în aer și răspund cu ce era când au plecat.
let holdDay: Promise<void> | null = null;
// Citirile setărilor rămân în aer cât e pusă; le încheie doar termenul lor.
let holdSettings = false;
// Termenele de 30 de secunde pornite și neexpirate; testul le încheie de mână.
const deadlines: AbortController[] = [];
const realTimeout = AbortSignal.timeout.bind(AbortSignal);

const fakeFetch: typeof fetch = async (input, init) => {
  const url = decodeURIComponent(String(input instanceof Request ? input.url : input));
  if (url.includes("api.telegram.org")) {
    if (url.endsWith("/sendMessage")) {
      const body = JSON.parse(String(init?.body));
      sent.push({ chat: String(body.chat_id), text: String(body.text) });
      if (refused && String(body.chat_id) === "-100") {
        return Response.json({ ok: false, error_code: 403, description: "Forbidden: bot was kicked" }, { status: 403 });
      }
      if (broken && String(body.chat_id) === "-100") {
        return Response.json({ ok: false, error_code: 502, description: "Bad Gateway" }, { status: 502 });
      }
    }
    return Response.json({ ok: true, result: { message_id: 1, url: "", pending_update_count: 0 } });
  }
  const path = new URL(url).pathname.split("/").at(-1)!;
  if (path === "bot_config") {
    if (holdSettings) {
      await new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(new DOMException("timeout", "TimeoutError")));
      });
    }
    return Response.json(new Headers(init?.headers).get("accept")?.includes("object") ? config : [config]);
  }
  if (path === "training_sessions") {
    const dayRead = url.includes("select=id,starts_at,status");
    if (dayRead && dayDown) return Response.json({ message: "down" }, { status: 500 });
    const day = /session_date=eq\.(\d{4}-\d{2}-\d{2})/.exec(url)?.[1];
    const start = day && trainings.get(day);
    if (dayRead) await holdDay;
    return Response.json(start
      ? [{ id: `t-${day}`, session_date: day, starts_at: start, location: "Parc", status: "scheduled" }]
      : []);
  }
  if (path === "telegram_training_members") return Response.json([{ id: "m1", full_name: "Ana" }]);
  return Response.json(url.includes("/rpc/") ? null : []);
};

before(async () => {
  Object.assign(process.env, {
    BOT_SCHEDULER: "on", BOT_MONITOR_TOKEN: "", PUBLIC_URL: "",
    SUPABASE_URL: "http://supabase.invalid", SUPABASE_SERVICE_ROLE_KEY: "test-fara-cheie",
    TELEGRAM_BOT_TOKEN: "fake-token", TELEGRAM_ADMIN_CHAT_IDS: "17", TELEGRAM_GROUP_CHAT_ID: "-100",
  });
  for (const method of ["log", "warn", "error"] as const) mock.method(console, method, () => {});
  globalThis.fetch = fakeFetch;
  mock.method(AbortSignal, "timeout", (ms: number) => {
    if (ms !== 30_000) return realTimeout(ms);
    const deadline = new AbortController();
    deadlines.push(deadline);
    return deadline.signal;
  });
  mock.method(express.application, "listen", () => {});
  mock.method(cron, "schedule", (_expression: string, work: () => Promise<void>) => { tick = work; });
  mock.timers.enable({ apis: ["Date"], now: at("2027-02-01", "05:00:00") });
  await import("../src/index.js");
});

beforeEach(() => {
  dayDown = false;
  refused = false;
  broken = false;
  holdDay = null;
  holdSettings = false;
  deadlines.length = 0;
  sent.length = 0;
});

after(() => {
  mock.timers.reset();
  mock.restoreAll();
  globalThis.fetch = realFetch;
});

// Pornește ticul acelui minut fără să-l aștepte: poate rămâne în aer.
const begin = async (day: string, time: string) => {
  mock.timers.setTime(at(day, time));
  const ticking = tick();
  await sleep(60);
  return ticking;
};
const startAt = async (day: string, time: string) => { await begin(day, time); };
const minutes = async (day: string, hour: string, from: number, to: number) => {
  for (let m = from; m <= to; m++) await startAt(day, `${hour}:${String(m).padStart(2, "0")}:00`);
};
// Ca `minutes`, dar cu setările agățate: după fiecare minut trece termenul citirii.
// Un tic căruia citirea nu-i pune termen rămâne în aer.
async function hungMinutes(day: string, hour: string, from: number, to: number) {
  holdSettings = true;
  for (let m = from; m <= to; m++) {
    await startOrHang(day, `${hour}:${String(m).padStart(2, "0")}:00`);
  }
  holdSettings = false;
}
async function startOrHang(day: string, time: string) {
  mock.timers.setTime(at(day, time));
  const ticking = tick();
  await sleep(30);
  for (const deadline of deadlines.splice(0)) deadline.abort();
  await Promise.race([ticking, sleep(60)]);
  await sleep(30);
}
const toGroup = () => sent.filter((m) => m.chat === "-100").map((m) => m.text);
const alerts = (about: RegExp) => sent.filter((m) => m.chat === "17" && about.test(m.text));
const DAY_UNREAD = /Nu pot citi antrenamentul de azi/;

test("setările agățate în timpul unei pane: alerta zilei pleacă totuși la timp", async () => {
  await startAt("2027-02-02", "10:00:00");
  dayDown = true;
  await hungMinutes("2027-02-02", "10", 1, 7);
  assert.equal(alerts(DAY_UNREAD).length, 1);
});

test("setările agățate peste miezul nopții, într-o pană: tot o singură alertă", async () => {
  await startAt("2027-02-03", "23:40:00");
  dayDown = true;
  await minutes("2027-02-03", "23", 41, 57);
  await hungMinutes("2027-02-03", "23", 58, 59);
  await hungMinutes("2027-02-04", "00", 0, 3);
  await minutes("2027-02-04", "00", 4, 15);
  assert.equal(alerts(DAY_UNREAD).length, 1);
});

test("o citire reușită, ajunsă târziu, nu șterge minutul ratat după ce ea a pornit", async () => {
  const day = "2027-02-08";
  trainings.set(day, "19:00:00");
  await startAt(day, "09:00:00");
  let release!: () => void;
  holdDay = new Promise((resolve) => { release = resolve; });
  const late = begin(day, "15:59:00"); // pleacă înaintea mutării
  await sleep(90);
  holdDay = null;
  trainings.set(day, "18:00:00");
  dayDown = true;
  await startAt(day, "16:00:00");
  release();
  await late;
  dayDown = false;
  await startAt(day, "16:01:00");
  await startAt(day, "16:02:00");
  assert.deepEqual(toGroup(), []);
  assert.equal(alerts(/Reminderul automat n-a plecat — antrenamentul de azi nu s-a putut citi la 16:00/).length, 1);
});

test("o citire veche care eșuează târziu duce pana la 5 minute: alerta pleacă atunci, nu mai târziu", async () => {
  const day = "2027-02-10";
  await startAt(day, "09:00:00");
  let fail!: () => void;
  holdDay = new Promise((_resolve, reject) => { fail = () => reject(new Error("timeout")); });
  const old = begin(day, "10:00:00");
  await sleep(90);
  holdDay = null;
  dayDown = true;
  await minutes(day, "10", 1, 5);
  assert.deepEqual(alerts(DAY_UNREAD), []);
  fail();
  await old;
  await sleep(60);
  assert.equal(alerts(DAY_UNREAD).length, 1);
});

test("un reminder pe care Telegram îl refuză e spus organizatorilor o dată și nu se retrimite", async () => {
  const day = "2027-02-11";
  trainings.set(day, "18:00:00");
  await startAt(day, "09:00:00");
  refused = true;
  await startAt(day, "16:00:00");
  refused = false;
  await minutes(day, "16", 1, 3);
  assert.equal(toGroup().length, 1); // singura încercare, cea refuzată
  const told = alerts(/Reminderul automat n-a plecat/);
  assert.equal(told.length, 1);
  assert.match(told[0].text, /Telegram l-a refuzat \(cod [0-9a-f]{8}\); nu se mai trimite singur/);
});

test("un reminder la care Telegram răspunde 5xx poate că a plecat: organizatorii nu aud că n-a plecat", async () => {
  const day = "2027-02-12";
  trainings.set(day, "18:00:00");
  await startAt(day, "09:00:00");
  broken = true;
  await startAt(day, "16:00:00");
  broken = false;
  await minutes(day, "16", 1, 2);
  assert.equal(toGroup().length, 1);
  assert.deepEqual(alerts(/Reminderul automat n-a plecat/), []);
});
