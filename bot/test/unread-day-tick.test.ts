import assert from "node:assert/strict";
import { after, before, beforeEach, mock, test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import express from "express";
import cron from "node-cron";

// Citirile eșuate în ticul adevărat din index.ts. Ceasul merge doar înainte:
// fiecare test folosește o zi de după cel dinainte.
const at = (day: string, time: string) => Date.parse(`${day}T${time}+02:00`);
const realFetch = globalThis.fetch;

const ON = {
  updated_at: "2026-12-01T00:00:00Z", enabled: true,
  poll_days: [] as number[], poll_time: "00:00", summary_days: [] as number[], summary_time: "00:00",
  auto_reminder_enabled: false,
};
let config = ON;
const down = new Set<string>();
// Câte dintre următoarele citiri ale antrenamentului zilei eșuează. Alte citiri din
// același tabel (sondajele de redesenat) nu le consumă.
let dayReadsDown = 0;
const trainings = new Map<string, string>();
const sent: { chat: string; text: string }[] = [];
let inactivityRuns = 0;
let tick: () => Promise<void>;
// Următoarea citire a prezenței rămâne în aer până îi dăm drumul; `false` o face să eșueze.
let hold: Promise<boolean> | null = null;
// La fel pentru citirea antrenamentului zilei, pentru toate ticurile cât e pusă.
let holdDay: Promise<boolean> | null = null;
// Următorul tic așteaptă setările, deci își citește ziua mai târziu.
let holdConfig: Promise<void> | null = null;

const fakeFetch: typeof fetch = async (input, init) => {
  const url = decodeURIComponent(String(input instanceof Request ? input.url : input));
  if (url.includes("api.telegram.org")) {
    if (url.endsWith("/sendMessage")) {
      const body = JSON.parse(String(init?.body));
      sent.push({ chat: String(body.chat_id), text: String(body.text) });
    }
    return Response.json({ ok: true, result: { message_id: 1, url: "", pending_update_count: 0 } });
  }
  const path = new URL(url).pathname.split("/").at(-1)!;
  if (path === "attendance" && hold) {
    const gate = hold;
    hold = null;
    if (!await gate) return Response.json({ message: "down" }, { status: 500 });
  }
  if (holdConfig && path === "bot_config") {
    const gate = holdConfig;
    holdConfig = null;
    await gate;
  }
  if (holdDay && url.includes("select=id,starts_at,status")) {
    if (!await holdDay) return Response.json({ message: "down" }, { status: 500 });
  }
  if (down.has(path) || (url.includes("select=id,starts_at,status") && dayReadsDown-- > 0)) return Response.json({ message: "down" }, { status: 500 });
  if (path === "bot_config") {
    return Response.json(new Headers(init?.headers).get("accept")?.includes("object") ? config : [config]);
  }
  if (path === "inactivity_maintain") inactivityRuns += 1;
  if (path.startsWith("inactivity_")) return Response.json([]);
  if (path === "training_sessions") {
    // Verificarea de liniște: sondajele zilelor cerute sunt în grup.
    const polls = /session_date=in\.\(([^)]*)\)/.exec(url)?.[1];
    if (polls) return Response.json(polls.split(",").map((d) => ({ session_date: d.replaceAll('"', ""), poll_message_id: 5 })));
    const day = /session_date=eq\.(\d{4}-\d{2}-\d{2})/.exec(url)?.[1];
    const start = day && trainings.get(day);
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
  mock.method(express.application, "listen", () => {});
  mock.method(cron, "schedule", (_expression: string, work: () => Promise<void>) => { tick = work; });
  mock.timers.enable({ apis: ["Date"], now: at("2027-02-01", "05:00:00") });
  await import("../src/index.js");
});

beforeEach(() => {
  down.clear();
  dayReadsDown = 0;
  hold = null;
  holdDay = null;
  holdConfig = null;
  sent.length = 0;
  inactivityRuns = 0;
});

after(() => {
  mock.timers.reset();
  mock.restoreAll();
  globalThis.fetch = realFetch;
});

const startAt = async (day: string, time: string) => {
  mock.timers.setTime(at(day, time));
  await tick();
  await sleep(60);
};
const toGroup = () => sent.filter((m) => m.chat === "-100").map((m) => m.text);
const alerts = (about: RegExp) => sent.filter((m) => m.chat === "17" && about.test(m.text));

test("comutatorul general oprit rămâne oprit după o citire eșuată: nici inactivitate, nici alerta de liniște", async () => {
  config = { ...ON, enabled: false, poll_days: [0, 1, 2, 3, 4, 5, 6], poll_time: "11:00" };
  await startAt("2027-02-01", "08:00:00");
  down.add("bot_config");
  await startAt("2027-02-01", "09:00:00");
  await startAt("2027-02-01", "14:10:00");
  await startAt("2027-02-01", "23:30:00");
  assert.equal(inactivityRuns, 0);
  assert.deepEqual(alerts(/niciun mesaj de la Telegram/), []);
});

test("alerta de liniște urmează ora sondajului din ultimele setări citite și pleacă o singură dată", async () => {
  config = { ...ON, poll_days: [0, 1, 2, 3, 4, 5, 6], poll_time: "11:00" };
  await startAt("2027-02-02", "10:00:00");
  sent.length = 0; // alerta pentru sondajul de ieri, dată cu setările citite
  down.add("bot_config");
  await startAt("2027-02-02", "14:00:00");
  await startAt("2027-02-02", "14:10:00");
  down.clear();
  await startAt("2027-02-02", "14:20:00");
  assert.equal(alerts(/niciun mesaj de la Telegram/).length, 1);
});

test("antrenamentul zilei necitit la ora reminderului: grupul nu primește nimic, organizatorii află o dată", async () => {
  config = { ...ON, auto_reminder_enabled: true };
  trainings.set("2027-02-03", "18:00:00");
  await startAt("2027-02-03", "09:00:00");
  down.add("training_sessions");
  await startAt("2027-02-03", "16:00:00");
  await startAt("2027-02-03", "16:01:00");
  assert.deepEqual(toGroup(), []);
  assert.equal(alerts(/Reminderul automat n-a plecat — citirea bazei a eșuat/).length, 1);
});

for (const [day, table] of [["2027-02-04", "attendance"], ["2027-02-05", "telegram_training_members"]]) {
  test(`reminderul cu ${table} necitit: fără „0 confirmați” în grup, o singură alertă`, async () => {
    config = { ...ON, auto_reminder_enabled: true };
    trainings.set(day, "18:00:00");
    down.add(table);
    await startAt(day, "16:00:00");
    await startAt(day, "16:01:00");
    assert.deepEqual(toGroup(), []);
    assert.equal(alerts(/Reminderul automat n-a plecat/).length, 1);
  });
}

const DAY_UNREAD = /Nu pot citi antrenamentul de azi/;
const minutes = async (day: string, hour: string, from: number, to: number) => {
  for (let m = from; m <= to; m++) await startAt(day, `${hour}:${String(m).padStart(2, "0")}:00`);
};

test("antrenamentul zilei necitit de la începutul zilei: organizatorii află după câteva minute, o singură dată", async () => {
  config = { ...ON, auto_reminder_enabled: true };
  down.add("training_sessions");
  await minutes("2027-02-08", "00", 0, 4);
  assert.deepEqual(alerts(DAY_UNREAD), []);
  await minutes("2027-02-08", "00", 5, 12);
  assert.deepEqual(toGroup(), []);
  assert.equal(alerts(DAY_UNREAD).length, 1);
});

test("raportul de dimineață necitit: organizatorii află că n-a putut fi citit, nu că azi nu e antrenament", async () => {
  config = { ...ON, summary_days: [2], summary_time: "06:00" };
  down.add("training_sessions");
  await startAt("2027-02-09", "06:00:00");
  assert.deepEqual(alerts(/niciun antrenament programat|Vin \(0\)/), []);
  assert.equal(alerts(/Raportul de dimineață n-a plecat — citirea bazei a eșuat/).length, 1);
});

const inGroup = (time: RegExp) => toGroup().filter((text) => text.startsWith("⏰") && time.test(text));

test("mutat mai târziu cât citirea zilei eșuează: nimic la ora veche, o dată la cea nouă", async () => {
  config = { ...ON, auto_reminder_enabled: true };
  trainings.set("2027-02-10", "18:00:00");
  await startAt("2027-02-10", "09:00:00");
  trainings.set("2027-02-10", "19:00:00");
  dayReadsDown = 1; // ticul o ratează, citirea reminderului reușește
  await startAt("2027-02-10", "16:00:00");
  assert.deepEqual(toGroup(), []);
  down.add("training_sessions"); // ora nouă o știe din citirea reminderului
  await startAt("2027-02-10", "16:30:00");
  down.clear();
  dayReadsDown = 1;
  await startAt("2027-02-10", "17:00:00");
  await startAt("2027-02-10", "17:01:00");
  assert.equal(inGroup(/azi la 19:00/).length, 1);
  assert.equal(toGroup().length, 1);
});

test("mutat mai târziu cât nu se poate citi nimic la ora veche: pleacă la cea nouă", async () => {
  config = { ...ON, auto_reminder_enabled: true };
  trainings.set("2027-02-11", "18:00:00");
  await startAt("2027-02-11", "09:00:00");
  trainings.set("2027-02-11", "19:00:00");
  down.add("training_sessions");
  await startAt("2027-02-11", "16:00:00");
  assert.equal(alerts(/Reminderul automat n-a plecat/).length, 1);
  down.clear();
  await startAt("2027-02-11", "17:00:00");
  await startAt("2027-02-11", "17:01:00");
  assert.equal(inGroup(/azi la 19:00/).length, 1);
  assert.equal(toGroup().length, 1);
});

test("mutat mai devreme cât citirea zilei eșuează: nimic la ora veche, o dată la cea nouă", async () => {
  config = { ...ON, auto_reminder_enabled: true };
  trainings.set("2027-02-12", "18:00:00");
  await startAt("2027-02-12", "09:00:00");
  trainings.set("2027-02-12", "12:00:00");
  dayReadsDown = 1;
  await startAt("2027-02-12", "16:00:00"); // antrenamentul a fost deja
  assert.deepEqual(toGroup(), []);
  trainings.set("2027-02-13", "18:00:00");
  await startAt("2027-02-13", "09:00:00");
  trainings.set("2027-02-13", "17:00:00");
  await startAt("2027-02-13", "15:00:00");
  dayReadsDown = 1;
  await startAt("2027-02-13", "16:00:00");
  assert.equal(inGroup(/azi la 17:00/).length, 1);
  assert.equal(toGroup().length, 1);
});

test("o zi citită deja, apoi necitită minute în șir: organizatorii află o dată", async () => {
  config = { ...ON, auto_reminder_enabled: true };
  trainings.set("2027-02-15", "18:00:00");
  await startAt("2027-02-15", "10:00:00");
  down.add("training_sessions");
  await minutes("2027-02-15", "10", 1, 5);
  assert.deepEqual(alerts(DAY_UNREAD), []);
  await minutes("2027-02-15", "10", 6, 9);
  assert.equal(alerts(DAY_UNREAD).length, 1);
});

test("o singură citire eșuată după pornire sau la miezul nopții nu trimite nimic", async () => {
  config = { ...ON, auto_reminder_enabled: true };
  dayReadsDown = 1;
  await startAt("2027-02-16", "00:00:00");
  await startAt("2027-02-16", "00:01:00");
  down.add("training_sessions");
  await startAt("2027-02-16", "00:04:00");
  down.clear();
  await startAt("2027-02-16", "00:05:00");
  down.add("training_sessions");
  await startAt("2027-02-16", "00:09:00"); // o citire reușită rupe șirul
  assert.deepEqual(alerts(DAY_UNREAD), []);
});

// Reminderul de la 16:00 rămâne cu prezența în aer, iar antrenamentul se mută cu 5 minute.
async function hungThenMoved(day: string) {
  config = { ...ON, auto_reminder_enabled: true };
  trainings.set(day, "18:00:00");
  await startAt(day, "09:00:00");
  let release!: (worked: boolean) => void;
  hold = new Promise((resolve) => { release = resolve; });
  await startAt(day, "16:00:00");
  trainings.set(day, "18:05:00");
  return async (worked: boolean) => {
    release(worked);
    await sleep(60);
  };
}

test("citire agățată și antrenament mutat cu câteva minute: un singur reminder, cu ora nouă", async () => {
  const release = await hungThenMoved("2027-02-17");
  await startAt("2027-02-17", "16:05:00");
  await release(true);
  assert.equal(toGroup().length, 1);
  assert.equal(inGroup(/azi la 18:05/).length, 1);
});

test("citirea agățată se întoarce înaintea orei noi: nimic cu ora veche", async () => {
  const release = await hungThenMoved("2027-02-18");
  await startAt("2027-02-18", "16:01:00");
  await release(true);
  assert.deepEqual(toGroup(), []);
  await startAt("2027-02-18", "16:05:00");
  assert.equal(toGroup().length, 1);
  assert.equal(inGroup(/azi la 18:05/).length, 1);
});

test("citirea agățată eșuează după ce reminderul a plecat: nimeni nu aude că n-a plecat", async () => {
  const release = await hungThenMoved("2027-02-19");
  await startAt("2027-02-19", "16:05:00");
  await release(false);
  assert.equal(toGroup().length, 1);
  assert.deepEqual(alerts(/Reminderul automat n-a plecat/), []);
});

const SKIPPED = /Reminderul automat n-a plecat — antrenamentul de azi nu s-a putut citi la/;

test("ziua necitită chiar la ora reminderului, după pornire: organizatorii află o dată", async () => {
  config = { ...ON, auto_reminder_enabled: true };
  trainings.set("2027-02-20", "18:00:00");
  dayReadsDown = 1;
  await startAt("2027-02-20", "16:00:00");
  await startAt("2027-02-20", "16:01:00");
  await startAt("2027-02-20", "16:02:00");
  assert.deepEqual(toGroup(), []);
  assert.equal(alerts(SKIPPED).length, 1);
  assert.match(alerts(SKIPPED)[0].text, /16:00/);
});

test("antrenament mutat, necitit în minutul orei noi: organizatorii află o dată", async () => {
  config = { ...ON, auto_reminder_enabled: true };
  trainings.set("2027-02-21", "18:00:00");
  await startAt("2027-02-21", "09:00:00");
  trainings.set("2027-02-21", "19:00:00");
  dayReadsDown = 1;
  await startAt("2027-02-21", "17:00:00");
  await startAt("2027-02-21", "17:01:00");
  await startAt("2027-02-21", "17:02:00");
  assert.deepEqual(toGroup(), []);
  assert.equal(alerts(SKIPPED).length, 1);
});

test("o citire eșuată când niciun reminder nu e de trimis nu spune nimic", async () => {
  config = { ...ON, auto_reminder_enabled: true };
  trainings.set("2027-02-22", "18:00:00");
  dayReadsDown = 1;
  await startAt("2027-02-22", "12:00:00");
  await startAt("2027-02-22", "12:01:00");
  assert.deepEqual(sent, []);
});

test("o mutare de după citirea reușită nu dă vina pe o citire eșuată mai devreme", async () => {
  config = { ...ON, auto_reminder_enabled: true };
  trainings.set("2027-02-22", "18:00:00");
  dayReadsDown = 1;
  await startAt("2027-02-22", "15:00:00");
  await startAt("2027-02-22", "15:01:00");
  trainings.set("2027-02-22", "17:00:00");
  await startAt("2027-02-22", "15:30:00");
  assert.deepEqual(alerts(SKIPPED), []);
});

test("o pană peste miezul nopții e o singură alertă", async () => {
  config = { ...ON, auto_reminder_enabled: true };
  down.add("training_sessions");
  await minutes("2027-02-23", "23", 50, 59);
  await minutes("2027-02-24", "00", 0, 10);
  assert.equal(alerts(DAY_UNREAD).length, 1);
});

test("o citire reușită încheie șirul: eșecuri de dinainte și de după nu se adună", async () => {
  config = { ...ON, auto_reminder_enabled: true };
  down.add("training_sessions");
  await minutes("2027-02-25", "10", 0, 2);
  down.clear();
  await minutes("2027-02-25", "10", 3, 3);
  down.add("training_sessions");
  await minutes("2027-02-25", "10", 4, 6);
  assert.deepEqual(alerts(DAY_UNREAD), []);
});

// Ticul de la acel minut rămâne cu citirea zilei în aer; întoarce cum o închei.
async function hungTick(day: string, time: string) {
  let release!: (worked: boolean) => void;
  holdDay = new Promise((resolve) => { release = resolve; });
  mock.timers.setTime(at(day, time));
  const ticking = tick();
  await sleep(60);
  holdDay = null;
  return async (worked: boolean) => {
    release(worked);
    await ticking;
    await sleep(60);
  };
}

test("un tic mai vechi a cărui citire eșuează târziu nu întârzie alerta", async () => {
  config = { ...ON, auto_reminder_enabled: true };
  await startAt("2027-03-01", "10:00:00");
  const release = await hungTick("2027-03-01", "10:01:00");
  down.add("training_sessions");
  await minutes("2027-03-01", "10", 2, 5);
  await release(false);
  await minutes("2027-03-01", "10", 6, 6);
  assert.equal(alerts(DAY_UNREAD).length, 1);
});

test("citiri agățate câteva minute nu arată ca o pauză a ticurilor", async () => {
  config = { ...ON, auto_reminder_enabled: true };
  await startAt("2027-03-02", "10:00:00");
  down.add("training_sessions");
  await minutes("2027-03-02", "10", 1, 1);
  const hung = [];
  for (const m of [2, 3, 4, 5]) hung.push(await hungTick("2027-03-02", `10:0${m}:00`));
  await minutes("2027-03-02", "10", 6, 6);
  assert.equal(alerts(DAY_UNREAD).length, 1);
  for (const release of hung) await release(false);
  await minutes("2027-03-02", "10", 7, 8);
  assert.equal(alerts(DAY_UNREAD).length, 1);
});

test("o citire mai veche care reușește târziu nu ia numărătoarea de la capăt", async () => {
  config = { ...ON, auto_reminder_enabled: true };
  await startAt("2027-03-03", "10:00:00");
  const release = await hungTick("2027-03-03", "10:01:00");
  down.add("training_sessions");
  await minutes("2027-03-03", "10", 2, 4);
  down.clear();
  await release(true);
  down.add("training_sessions");
  await minutes("2027-03-03", "10", 5, 7);
  assert.equal(alerts(DAY_UNREAD).length, 1);
});

test("o citire de dinaintea penei care eșuează după miezul nopții nu aduce a doua alertă", async () => {
  config = { ...ON, auto_reminder_enabled: true };
  const release = await hungTick("2027-03-04", "23:48:00");
  await startAt("2027-03-04", "23:49:00");
  down.add("training_sessions");
  await minutes("2027-03-04", "23", 50, 59);
  await release(false);
  await minutes("2027-03-05", "00", 0, 3);
  assert.equal(alerts(DAY_UNREAD).length, 1);
});

// Rezumatul pleacă lunea la 06:00; în celelalte zile antrenamentul e un extra.
const MONDAY_SUMMARY = { ...ON, summary_days: [1], summary_time: "06:00" };
const SUMMARY_SKIPPED = /Raportul de dimineață n-a plecat — antrenamentul de azi nu s-a putut citi la 06:00/;
const summaries = () => alerts(/^📋/);

test("raportul pentru un extra, cu ziua necitită în minutul lui după pornire: organizatorii află o dată", async () => {
  config = MONDAY_SUMMARY;
  trainings.set("2027-03-09", "18:00:00");
  dayReadsDown = 1;
  await startAt("2027-03-09", "06:00:00");
  assert.deepEqual(sent, []);
  await startAt("2027-03-09", "06:01:00");
  await startAt("2027-03-09", "06:02:00");
  assert.equal(alerts(SUMMARY_SKIPPED).length, 1);
  assert.equal(sent.length, 1);
});

test("extra adăugat după ultima citire reușită, necitit în minutul raportului: organizatorii află o dată", async () => {
  config = MONDAY_SUMMARY;
  await startAt("2027-03-10", "05:00:00");
  trainings.set("2027-03-10", "18:00:00");
  down.add("training_sessions");
  await startAt("2027-03-10", "06:00:00");
  down.clear();
  await startAt("2027-03-10", "06:01:00");
  await startAt("2027-03-10", "06:02:00");
  assert.equal(alerts(SUMMARY_SKIPPED).length, 1);
  assert.equal(sent.length, 1);
});

test("o citire eșuată când niciun raport nu e de trimis nu spune nimic", async () => {
  config = MONDAY_SUMMARY;
  dayReadsDown = 1;
  await startAt("2027-03-11", "06:00:00"); // fără antrenament
  await startAt("2027-03-11", "06:01:00");
  trainings.set("2027-03-12", "18:00:00");
  dayReadsDown = 1;
  await startAt("2027-03-12", "05:59:00"); // nu e minutul raportului
  await startAt("2027-03-12", "06:01:00");
  assert.deepEqual(sent, []);
});

test("un raport care a plecat totuși nu e anunțat ca sărit", async () => {
  config = MONDAY_SUMMARY;
  trainings.set("2027-03-15", "18:00:00");
  dayReadsDown = 1; // ticul nu citește ziua, raportul da
  await startAt("2027-03-15", "06:00:00");
  await startAt("2027-03-15", "06:01:00");
  trainings.set("2027-03-16", "18:00:00");
  await startAt("2027-03-16", "05:00:00");
  dayReadsDown = 1; // extra deja știut
  await startAt("2027-03-16", "06:00:00");
  await startAt("2027-03-16", "06:01:00");
  assert.equal(summaries().length, 2);
  assert.deepEqual(alerts(SUMMARY_SKIPPED), []);
});

test("un tic care a așteptat minute înaintea citirii nu lungește pana", async () => {
  config = { ...ON, auto_reminder_enabled: true };
  await startAt("2027-03-17", "09:59:00");
  let release!: () => void;
  holdConfig = new Promise((resolve) => { release = resolve; });
  mock.timers.setTime(at("2027-03-17", "10:00:00"));
  const waiting = tick();
  await sleep(60);
  await minutes("2027-03-17", "10", 1, 9);
  down.add("training_sessions");
  mock.timers.setTime(at("2027-03-17", "10:10:00"));
  release();
  await waiting;
  await minutes("2027-03-17", "10", 10, 11);
  assert.deepEqual(alerts(DAY_UNREAD), []);
});
