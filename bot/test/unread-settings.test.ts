import assert from "node:assert/strict";
import { after, before, mock, test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import express from "express";
import cron from "node-cron";

// Botul pornit care n-a citit încă setările: nimic nu pleacă în grup după
// DEFAULT_CONFIG. Fișier separat, fiindcă ultimele setări citite țin de proces.
const at = (time: string) => Date.parse(`2027-02-01T${time}+02:00`); // o zi de luni
const realFetch = globalThis.fetch;
const groupSends: string[] = [];
const alerts: string[] = [];
let inserts = 0;
let inactivityRuns = 0;
let refuseAlerts = 1;
let tick: () => Promise<void>;

// Setările nu se pot citi; restul bazei răspunde.
const fakeFetch: typeof fetch = async (input, init) => {
  const url = decodeURIComponent(String(input instanceof Request ? input.url : input));
  if (url.includes("api.telegram.org")) {
    if (url.endsWith("/sendMessage")) {
      const body = JSON.parse(String(init?.body));
      if (String(body.chat_id) === "-100") groupSends.push(String(body.text));
      else if (String(body.text).includes("setările")) {
        alerts.push(String(body.text));
        if (refuseAlerts-- > 0) return Response.json({ ok: false, error_code: 400, description: "refuzat" });
      }
    }
    return Response.json({ ok: true, result: { message_id: 1, url: "", pending_update_count: 0 } });
  }
  if (url.includes("/rpc/inactivity_")) inactivityRuns += 1;
  if (url.includes("/bot_config")) return Response.json({ message: "down" }, { status: 500 });
  if (url.includes("/training_sessions") && init?.method === "POST") {
    inserts += 1;
    return Response.json({ id: "t-nou" });
  }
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
  mock.timers.enable({ apis: ["Date"], now: at("05:00:00") });
  await import("../src/index.js");
});

after(() => {
  mock.timers.reset();
  mock.restoreAll();
  globalThis.fetch = realFetch;
});

const startAt = async (time: string) => {
  mock.timers.setTime(at(time));
  await tick();
  await sleep(60);
};

test("nicio citire reușită: joburile nu trimit nimic, iar organizatorii află o singură dată", async () => {
  await startAt("09:04:00"); // alerta e refuzată: se reia la ticul următor
  await startAt("09:05:00");
  await startAt("20:00:00"); // ora sondajului de rezervă
  await startAt("20:01:00");
  assert.deepEqual(groupSends, []);
  assert.equal(inserts, 0);
  assert.equal(inactivityRuns, 0); // nici verificarea de inactivitate nu pornește
  assert.equal(alerts.length, 2);
  assert.match(alerts[1], /^⚠️ Nu pot citi setările botului de la pornire/);
  assert.match(alerts[1], /al cărui minut trece între timp nu se mai trimite în ziua aceea/);
  assert.match(alerts[1], /verificarea de inactivitate, alerta de liniște/);
});

test("nici sondajul cerut de organizatori nu pleacă cu setările de rezervă", async () => {
  const { sendPoll } = await import("../src/jobs/send-poll.js");
  assert.equal((await sendPoll({ force: true })).ok, false);
  assert.deepEqual(groupSends, []);
  assert.equal(inserts, 0);
});
