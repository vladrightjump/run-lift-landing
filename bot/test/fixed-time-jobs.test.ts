import assert from "node:assert/strict";
import { after, before, beforeEach, mock, test } from "node:test";
import { setImmediate as flush, setTimeout as sleep } from "node:timers/promises";
import express from "express";
import cron from "node-cron";

// Joburile la oră fixă (sondaj, rezumat, reminder, verificarea de luni) în ticul
// adevărat din index.ts, cu ceasul, rețeaua, cronul și portul simulate.
// Ceasul merge doar înainte: fiecare test folosește o zi de după cel dinainte.
const at = (day: string, time: string, offset = "+02:00") => Date.parse(`${day}T${time}${offset}`);
const realFetch = globalThis.fetch;
const realSchedule = cron.schedule;
const GROUP = "-100";

// Fără niciun job datorat; fiecare test pornește doar ce urmărește.
const OFF = {
  updated_at: "2026-12-01T00:00:00Z", enabled: true,
  poll_days: [] as number[], poll_time: "00:00", summary_days: [] as number[], summary_time: "00:00",
  auto_reminder_enabled: false,
};
let config = OFF;
const ALL_WEEK = [0, 1, 2, 3, 4, 5, 6];

// Antrenamentele din baza simulată: ziua → ora de început.
const trainings = new Map<string, string>();

// O citire de setări pusă aici ține ticul pe loc până când testul îi dă drumul.
const holds: { reached: () => void; gate: Promise<"ok" | "fail"> }[] = [];

const sent: { chat: string; text: string; poll: boolean }[] = [];
let pollDates: string[] = [];
let webhookReads = 0;
let tick: () => Promise<void>;

const fakeFetch: typeof fetch = async (input, init) => {
  const url = decodeURIComponent(String(input instanceof Request ? input.url : input));
  if (url.includes("api.telegram.org")) {
    if (url.endsWith("/getWebhookInfo")) webhookReads += 1;
    if (url.endsWith("/sendMessage")) {
      const body = JSON.parse(String(init?.body));
      sent.push({ chat: String(body.chat_id), text: String(body.text), poll: Boolean(body.reply_markup) });
    }
    return Response.json({ ok: true, result: { message_id: 1, url: "", pending_update_count: 0 } });
  }
  const single = new Headers(init?.headers).get("accept")?.includes("object");
  if (url.includes("/bot_config")) {
    const hold = holds.shift();
    if (hold) {
      hold.reached();
      if (await hold.gate === "fail") return Response.json({ message: "down" }, { status: 500 });
    }
    return Response.json(single ? config : [config]);
  }
  if (url.includes("/training_sessions")) {
    if (init?.method === "POST") return Response.json({ id: "t-nou" });
    const day = /session_date=eq\.(\d{4}-\d{2}-\d{2})/.exec(url)?.[1];
    // Citirea cu care începe sendPoll: una pentru fiecare pornire a sondajului.
    if (url.includes("select=id,poll_message_id,status,starts_at,location")) {
      if (day) pollDates.push(day);
      return Response.json([]);
    }
    const start = day && trainings.get(day);
    return Response.json(start
      ? [{ id: `t-${day}`, session_date: day, starts_at: start, location: "Parc", status: "scheduled" }]
      : []);
  }
  return Response.json(url.includes("/rpc/") ? null : []);
};

before(async () => {
  Object.assign(process.env, {
    BOT_SCHEDULER: "on", BOT_MONITOR_TOKEN: "", PUBLIC_URL: "",
    SUPABASE_URL: "http://supabase.invalid", SUPABASE_SERVICE_ROLE_KEY: "test-fara-cheie",
    TELEGRAM_BOT_TOKEN: "fake-token", TELEGRAM_ADMIN_CHAT_IDS: "17", TELEGRAM_GROUP_CHAT_ID: GROUP,
  });
  for (const method of ["log", "warn", "error"] as const) mock.method(console, method, () => {});
  globalThis.fetch = fakeFetch;
  mock.method(express.application, "listen", () => {});
  mock.method(cron, "schedule", (_expression: string, work: () => Promise<void>) => { tick = work; });
  mock.timers.enable({ apis: ["Date"], now: at("2026-12-20", "12:00:00") });
  await import("../src/index.js");
});

// Un test picat nu-și lasă trimiterile celui următor.
beforeEach(() => {
  sent.length = 0;
  pollDates = [];
  webhookReads = 0;
});

after(() => {
  mock.timers.reset();
  mock.restoreAll();
  globalThis.fetch = realFetch;
});

const startAt = (instant: number) => {
  mock.timers.setTime(instant);
  return tick();
};

// Pornește un tic care rămâne la citirea setărilor; `arrive` îl lasă să ajungă la
// decizie la ora dată.
async function slowTick(startedAt: number) {
  let reached = () => {};
  let open: (outcome: "ok" | "fail") => void = () => {};
  const waiting = new Promise<void>((resolve) => { reached = resolve; });
  holds.push({ reached, gate: new Promise((resolve) => { open = resolve; }) });
  const work = startAt(startedAt);
  await waiting;
  return {
    async arrive(instant: number, outcome: "ok" | "fail" = "ok") {
      mock.timers.setTime(instant);
      open(outcome);
      await work;
    },
  };
}

// Joburile pornesc fără să fie așteptate de tic. Întoarce câte au pornit de la
// ultima numărare și golește contoarele.
async function ran() {
  await sleep(60);
  const counts = {
    poll: pollDates.length,
    summary: sent.filter((m) => m.chat === "17" && m.text.startsWith("📋")).length,
    reminder: sent.filter((m) => m.chat === GROUP && m.text.startsWith("⏰")).length,
    webhook: webhookReads,
  };
  sent.length = 0;
  pollDates = [];
  webhookReads = 0;
  return counts;
}

// Fără citirile webhook-ului, pentru orele la care le face și verificarea la 10 minute.
async function ranMessages() {
  const { poll, summary, reminder } = await ran();
  return { poll, summary, reminder };
}

const NONE = { poll: 0, summary: 0, reminder: 0, webhook: 0 };
const ALL = { poll: 1, summary: 1, reminder: 1, webhook: 1 };

// Luni la 09:05 sunt datorate toate patru. Ticul de la 09:04 ia intervalul de 10
// minute, ca o citire a webhook-ului după el să vină doar de la verificarea de luni.
async function mondayWithAll(monday: string) {
  config = {
    ...OFF, poll_days: ALL_WEEK, poll_time: "09:05",
    summary_days: ALL_WEEK, summary_time: "09:05", auto_reminder_enabled: true,
  };
  trainings.set(monday, "11:05:00");
  await startAt(at(monday, "09:04:00"));
  await ran();
}

// ── Un tic lent ──────────────────────────────────────────────────────────────

const JOBS = [
  { name: "sondajul", day: "2026-12-22", due: { poll_days: ALL_WEEK, poll_time: "09:05" }, runs: { poll: 1 } },
  { name: "rezumatul", day: "2026-12-23", due: { summary_days: ALL_WEEK, summary_time: "09:05" }, runs: { summary: 1 } },
  { name: "reminderul", day: "2026-12-24", due: { auto_reminder_enabled: true }, runs: { reminder: 1 } },
  { name: "verificarea de luni", day: "2026-12-28", due: {}, runs: { webhook: 1 } },
];

for (const job of JOBS) {
  test(`un tic pornit în minutul lui rulează ${job.name} și când ajunge la decizie după`, async () => {
    config = { ...OFF, ...job.due };
    if (job.runs.reminder) trainings.set(job.day, "11:05:00");
    await startAt(at(job.day, "09:04:00"));
    await ran();

    const slow = await slowTick(at(job.day, "09:05:00"));
    await startAt(at(job.day, "09:06:00")); // ticul următor nu-l recuperează
    await slow.arrive(at(job.day, "09:06:05"));
    assert.deepEqual(await ran(), { ...NONE, ...job.runs });
  });
}

// ── Niciodată de două ori ────────────────────────────────────────────────────

test("două ticuri suprapuse din același minut rulează fiecare job o dată", async () => {
  await mondayWithAll("2027-01-04");
  const slow = await slowTick(at("2027-01-04", "09:05:00"));
  await startAt(at("2027-01-04", "09:05:30"));
  await slow.arrive(at("2027-01-04", "09:06:00"));
  assert.deepEqual(await ran(), ALL);
});

test("două ticuri la rând în același minut rulează fiecare job o dată", async () => {
  await mondayWithAll("2027-01-11");
  await startAt(at("2027-01-11", "09:05:00"));
  await startAt(at("2027-01-11", "09:05:40"));
  assert.deepEqual(await ran(), ALL);
});

test("un tic lent din minutul de dinainte nu le ia pe cele de acum", async () => {
  await mondayWithAll("2027-01-18");
  const slow = await slowTick(at("2027-01-18", "09:04:30"));
  await slow.arrive(at("2027-01-18", "09:05:00"));
  assert.deepEqual(await ran(), NONE);
  await startAt(at("2027-01-18", "09:05:01"));
  assert.deepEqual(await ran(), ALL);
});

// ── Comutatorul general și setările necitite ─────────────────────────────────

test("cu comutatorul oprit ticul lent nu trimite nimic, nici mai târziu", async () => {
  await mondayWithAll("2027-01-25");
  config = { ...config, enabled: false };
  const slow = await slowTick(at("2027-01-25", "09:05:00"));
  await slow.arrive(at("2027-01-25", "09:06:05"));
  config = { ...config, enabled: true };
  await startAt(at("2027-01-25", "09:06:10"));
  assert.deepEqual(await ran(), NONE);
});

test("setări necitite de un tic lent: rulează orarul de rezervă al minutului lui", async () => {
  // DEFAULT_CONFIG: sondaj lunea și miercurea la 20:00.
  config = OFF;
  const slow = await slowTick(at("2027-02-01", "20:00:00"));
  await slow.arrive(at("2027-02-01", "20:01:05"), "fail");
  assert.deepEqual(await ranMessages(), { poll: 1, summary: 0, reminder: 0 });
});

// ── Miezul nopții ────────────────────────────────────────────────────────────

test("un tic de la 23:59 care trece de miezul nopții lucrează pentru ziua lui", async () => {
  config = {
    ...OFF, poll_days: ALL_WEEK, poll_time: "23:59",
    summary_days: ALL_WEEK, summary_time: "23:59", auto_reminder_enabled: true,
  };
  trainings.set("2027-02-03", "01:59:00");
  const slow = await slowTick(at("2027-02-03", "23:59:00"));
  await slow.arrive(at("2027-02-04", "00:00:30"));
  await sleep(60);
  assert.deepEqual(pollDates, ["2027-02-04"]);
  assert.match(sent.find((m) => m.text.startsWith("📋"))?.text ?? "", /Prezențe — 3 feb/);
  assert.deepEqual(await ranMessages(), { poll: 1, summary: 1, reminder: 1 });
});

test("un job luat de ticul de la 00:00 nu-l oprește pe cel întârziat de la 23:59", async () => {
  config = { ...OFF, poll_days: ALL_WEEK, poll_time: "00:00", summary_days: ALL_WEEK, summary_time: "23:59" };
  const slow = await slowTick(at("2027-02-05", "23:59:00"));
  await startAt(at("2027-02-06", "00:00:00"));
  assert.deepEqual(await ranMessages(), { poll: 1, summary: 0, reminder: 0 });
  await slow.arrive(at("2027-02-06", "00:00:30"));
  assert.deepEqual(await ranMessages(), { poll: 0, summary: 1, reminder: 0 });
});

// ── Ora de vară și de iarnă ──────────────────────────────────────────────────

test("primăvara, un tic lent de dinaintea saltului își rulează jobul", async () => {
  // 28 martie 2027: de la 02:59 ceasul din Chișinău sare la 04:00.
  config = { ...OFF, summary_days: ALL_WEEK, summary_time: "02:59" };
  const slow = await slowTick(at("2027-03-28", "02:59:00"));
  await slow.arrive(at("2027-03-28", "04:00:00", "+03:00"));
  assert.deepEqual(await ranMessages(), { poll: 0, summary: 1, reminder: 0 });
});

test("toamna, minutul repetat rulează fiecare job o singură dată", async () => {
  // 31 octombrie 2027: 03:30 vine întâi la +03:00, apoi la +02:00.
  config = { ...OFF, poll_days: ALL_WEEK, poll_time: "03:30", summary_days: ALL_WEEK, summary_time: "03:30" };
  const slow = await slowTick(at("2027-10-31", "03:30:00", "+03:00"));
  await slow.arrive(at("2027-10-31", "03:31:05", "+03:00"));
  await startAt(at("2027-10-31", "03:30:00"));
  assert.deepEqual(await ranMessages(), { poll: 1, summary: 1, reminder: 0 });
});

// ── Repornirea ───────────────────────────────────────────────────────────────

// Repornit, botul uită ce a rulat. Nu rulează de două ori fiindcă node-cron
// adevărat dă primul tic abia în minutul următor, iar ticul judecă după el.
test("repornit în același minut, primul tic vine în minutul următor și nu mai rulează nimic", async () => {
  await mondayWithAll("2027-11-01");
  mock.timers.reset();
  mock.timers.enable({ apis: ["Date", "setTimeout"], now: at("2027-11-01", "09:05:00.005") });
  const beats: number[] = [];
  const task = realSchedule("* * * * *", () => { beats.push(Date.now()); }, { timezone: "UTC" });
  for (let second = 0; second < 61; second++) {
    mock.timers.tick(1000);
    await flush();
  }
  task.destroy();
  assert.equal(beats.length, 1);
  assert.equal(Math.floor(beats[0] / 60_000), at("2027-11-01", "09:06:00") / 60_000);

  mock.timers.reset();
  mock.timers.enable({ apis: ["Date"], now: beats[0] });
  await tick();
  assert.deepEqual(await ran(), NONE);
});
