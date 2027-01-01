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

// O citire pusă aici ține ticul pe loc până când testul îi dă drumul.
const holds: { path: string; reached: () => void; gate: Promise<"ok" | "fail"> }[] = [];
// Cât e adevărat, orice citire a setărilor eșuează.
let configDown = false;
const warnings: string[] = [];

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
  // Răspunsul poartă setările de la momentul cererii, nu de la cel al sosirii.
  const asked = config;
  const held = holds.findIndex((h) => url.includes(h.path));
  if (held >= 0) {
    const [hold] = holds.splice(held, 1);
    hold.reached();
    if (await hold.gate === "fail") return Response.json({ message: "down" }, { status: 500 });
  }
  if (url.includes("/bot_config")) {
    if (configDown) return Response.json({ message: "down" }, { status: 500 });
    return Response.json(single ? asked : [asked]);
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
  for (const method of ["log", "error"] as const) mock.method(console, method, () => {});
  mock.method(console, "warn", (line: string) => { warnings.push(String(line)); });
  globalThis.fetch = fakeFetch;
  mock.method(express.application, "listen", () => {});
  mock.method(cron, "schedule", (_expression: string, work: () => Promise<void>) => { tick = work; });
  mock.timers.enable({ apis: ["Date"], now: at("2026-12-20", "12:00:00") });
  await import("../src/index.js");
});

// Un test picat nu-și lasă trimiterile celui următor.
beforeEach(() => {
  configDown = false;
  warnings.length = 0;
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
async function slowTick(startedAt: number, path = "/bot_config") {
  let reached = () => {};
  let open: (outcome: "ok" | "fail") => void = () => {};
  const waiting = new Promise<void>((resolve) => { reached = resolve; });
  holds.push({ path, reached, gate: new Promise((resolve) => { open = resolve; }) });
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

test("setări necitite de un tic lent: nu rulează orarul de rezervă", async () => {
  // DEFAULT_CONFIG are sondaj lunea la 20:00; ultimele setări citite nu-l au.
  config = OFF;
  await startAt(at("2027-02-01", "19:59:00"));
  const slow = await slowTick(at("2027-02-01", "20:00:00"));
  await slow.arrive(at("2027-02-01", "20:01:05"), "fail");
  assert.deepEqual(await ranMessages(), { poll: 0, summary: 0, reminder: 0 });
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

// ── Setările necitite: ultimele citite, nu cele de rezervă ───────────────────

async function failedTick(day: string, time: string) {
  configDown = true;
  await startAt(at(day, time));
}

test("comutatorul oprit rămâne oprit când citirea eșuează, la timp sau lent", async () => {
  config = {
    ...OFF, enabled: false, poll_days: ALL_WEEK, poll_time: "20:00",
    summary_days: ALL_WEEK, summary_time: "06:00", auto_reminder_enabled: true,
  };
  await startAt(at("2027-02-08", "05:00:00"));
  await failedTick("2027-02-08", "09:04:00");
  await ran();
  await failedTick("2027-02-08", "09:05:00"); // luni: verificarea webhook-ului
  assert.deepEqual(await ran(), NONE);
  await failedTick("2027-02-09", "06:00:00"); // marți: rezumatul de rezervă
  assert.deepEqual(await ranMessages(), { poll: 0, summary: 0, reminder: 0 });
  configDown = false;
  const slow = await slowTick(at("2027-02-10", "20:00:00")); // miercuri: sondajul de rezervă
  await slow.arrive(at("2027-02-10", "20:01:05"), "fail");
  assert.deepEqual(await ranMessages(), { poll: 0, summary: 0, reminder: 0 });
});

test("pornit: o citire eșuată ține orarul, ora și locul salvate, nu pe cele de rezervă", async () => {
  config = {
    ...OFF, poll_days: [4], poll_time: "11:40", summary_days: [4], summary_time: "11:40",
    auto_reminder_enabled: true, training_time: "18:15:00", location: "Stadion",
  } as typeof OFF;
  trainings.set("2027-02-11", "13:40:00");
  await startAt(at("2027-02-11", "11:00:00"));
  await ran();
  await failedTick("2027-02-11", "11:40:00");
  await sleep(60);
  assert.match(sent.find((m) => m.poll)?.text ?? "", /18:15[\s\S]*Stadion|Stadion[\s\S]*18:15/);
  assert.deepEqual(await ranMessages(), { poll: 1, summary: 1, reminder: 1 });
  // Cardul organizatorilor și un antrenament extra pornesc de la aceleași setări.
  const { realPorts } = await import("../src/jobs/day-ops.js");
  const { snapshot } = await realPorts().state(null);
  assert.deepEqual([snapshot.trainingTime, snapshot.location], ["18:15", "Stadion"]);
  await failedTick("2027-02-15", "09:04:00");
  await ran();
  await failedTick("2027-02-15", "09:05:00");
  assert.deepEqual(await ran(), { ...NONE, webhook: 1 });
  await failedTick("2027-02-15", "20:00:00"); // sondajul de rezervă
  assert.deepEqual(await ranMessages(), { poll: 0, summary: 0, reminder: 0 });
});

test("o citire mai veche, ajunsă târziu, nu înlocuiește setările citite după ea", async () => {
  config = { ...OFF, poll_days: ALL_WEEK, poll_time: "11:00" };
  const old = await slowTick(at("2027-02-16", "10:00:00"));
  config = { ...config, enabled: false };
  await startAt(at("2027-02-16", "10:01:00"));
  await old.arrive(at("2027-02-16", "10:01:30"));
  await ran();
  await failedTick("2027-02-16", "11:00:00");
  assert.deepEqual(await ranMessages(), { poll: 0, summary: 0, reminder: 0 });
});

// ── Limita de întârziere ─────────────────────────────────────────────────────

// Alertele de job sărit și liniile lor din jurnal, de la ultima numărare.
async function skipped() {
  await sleep(60);
  const alerts = sent.filter((m) => m.text.startsWith("⚠️ Am sărit")).map((m) => m.text);
  const logged = warnings.filter((line) => line.includes("scheduled_job_skipped")).length;
  warnings.length = 0;
  return { alerts, logged };
}

const LATE = [
  { ...JOBS[0], days: ["2027-02-17", "2027-02-18"], label: "sondajul automat" },
  { ...JOBS[1], days: ["2027-02-19", "2027-02-20"], label: "raportul de dimineață" },
  { ...JOBS[2], days: ["2027-02-23", "2027-02-24"], label: "reminderul automat" },
  { ...JOBS[3], days: ["2027-03-01", "2027-03-08"], label: "verificarea de luni a webhook-ului" },
];

for (const job of LATE) {
  for (const [i, minutes] of [9, 11].entries()) {
    const day = job.days[i];
    const late = minutes > 10;
    test(`la ${minutes} minute după pornire, ${job.name} ${late ? "se sare, cu alertă" : "încă rulează"}`, async () => {
      config = { ...OFF, ...job.due };
      if (job.runs.reminder) trainings.set(day, "11:05:00");
      await startAt(at(day, "09:04:00"));
      await ran();
      const slow = await slowTick(at(day, "09:05:00"));
      await slow.arrive(at(day, `09:${5 + minutes}:00`));
      assert.deepEqual(await skipped(), late
        ? { alerts: [`⚠️ Am sărit ${job.label} — au trecut peste 10 minute de la ora lui.`], logged: 1 }
        : { alerts: [], logged: 0 });
      assert.deepEqual(await ran(), late ? NONE : { ...NONE, ...job.runs });
    });
  }
}

test("un antrenament care începe în cele 10 minute: rezumatul pleacă doar înaintea lui", async () => {
  for (const [day, arrival, sends] of [["2027-03-09", "06:04:00", 1], ["2027-03-10", "06:06:00", 0]] as const) {
    config = { ...OFF, summary_days: ALL_WEEK, summary_time: "06:00" };
    trainings.set(day, "06:05:00");
    const slow = await slowTick(at(day, "06:00:00"));
    await slow.arrive(at(day, arrival));
    assert.deepEqual(await skipped(), sends
      ? { alerts: [], logged: 0 }
      : { alerts: ["⚠️ Am sărit raportul de dimineață — antrenamentul a început deja."], logged: 1 });
    assert.deepEqual(await ranMessages(), { poll: 0, summary: sends, reminder: 0 });
  }
});

test("reminderul unui antrenament de dinaintea orei 02:00 pleacă, ca înainte", async () => {
  // Antrenament la 00:30: „cu două ore înainte” cade la 22:30 în aceeași zi, după el.
  config = { ...OFF, auto_reminder_enabled: true };
  trainings.set("2027-03-11", "00:30:00");
  await startAt(at("2027-03-11", "22:30:00"));
  assert.deepEqual(await skipped(), { alerts: [], logged: 0 });
  assert.deepEqual(await ranMessages(), { poll: 0, summary: 0, reminder: 1 });
});

// Început deja la pornirea ticului, antrenamentul nu oprește rezumatul; rămâne
// doar limita de 10 minute.
test("un antrenament început înaintea ticului nu oprește rezumatul", async () => {
  // La 07:00 fix, la timp; antrenament chiar în minutul ticului; duminică, extra
  // în afara zilelor de rezumat, cu un tic de 9 minute.
  for (const [day, training, days, arrival] of [
    ["2027-03-12", "06:30:00", ALL_WEEK, "07:00:00"],
    ["2027-03-13", "07:00:00", ALL_WEEK, "07:00:00"],
    ["2027-03-14", "06:30:00", [1], "07:09:00"],
  ] as const) {
    config = { ...OFF, summary_days: [...days], summary_time: "07:00" };
    trainings.set(day, training);
    const slow = await slowTick(at(day, "07:00:00"));
    await slow.arrive(at(day, arrival));
    assert.deepEqual(await skipped(), { alerts: [], logged: 0 });
    assert.deepEqual(await ranMessages(), { poll: 0, summary: 1, reminder: 0 });
  }
  config = { ...OFF, summary_days: ALL_WEEK, summary_time: "07:30" };
  const slow = await slowTick(at("2027-03-14", "07:30:00"));
  await slow.arrive(at("2027-03-14", "07:41:00"));
  assert.deepEqual((await skipped()).alerts, ["⚠️ Am sărit raportul de dimineață — au trecut peste 10 minute de la ora lui."]);
  assert.deepEqual(await ranMessages(), { poll: 0, summary: 0, reminder: 0 });
});

test("ajuns după miezul nopții, ticul de la 23:58 judecă antrenamentul zilei lui", async () => {
  config = { ...OFF, summary_days: ALL_WEEK, summary_time: "23:58" };
  trainings.set("2027-03-14", "23:59:00");
  const slow = await slowTick(at("2027-03-14", "23:58:00"));
  await slow.arrive(at("2027-03-15", "00:00:30"));
  assert.deepEqual((await skipped()).alerts, ["⚠️ Am sărit raportul de dimineață — antrenamentul a început deja."]);
  assert.deepEqual(await ranMessages(), { poll: 0, summary: 0, reminder: 0 });
});

test("și citirea antrenamentului agățată trece limita: sondajul plecat rămâne, restul se sare", async () => {
  await mondayWithAll("2027-03-15");
  const slow = await slowTick(at("2027-03-15", "09:05:00"), "select=id,starts_at,status");
  await slow.arrive(at("2027-03-15", "12:05:00"));
  assert.equal((await skipped()).alerts.length, 3);
  assert.deepEqual(await ran(), { ...NONE, poll: 1 });
});

test("jobul rulat de un tic la timp nu e anunțat ca sărit de cel întârziat", async () => {
  await mondayWithAll("2027-03-22");
  const slow = await slowTick(at("2027-03-22", "09:05:00"));
  await startAt(at("2027-03-22", "09:05:30"));
  await slow.arrive(at("2027-03-22", "12:00:00"));
  assert.deepEqual(await skipped(), { alerts: [], logged: 0 });
  assert.deepEqual(await ran(), ALL);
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

test("toamna, sondajul nu pleacă la a doua trecere nici când prima n-a rulat", async () => {
  // Ca după o repornire între cele două 03:45: nu există nicio revendicare.
  config = { ...OFF, poll_days: ALL_WEEK, poll_time: "03:45" };
  await startAt(at("2027-10-31", "03:45:00"));
  assert.deepEqual(await ranMessages(), { poll: 0, summary: 0, reminder: 0 });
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
