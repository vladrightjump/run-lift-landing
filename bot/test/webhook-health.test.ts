import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import type { WebhookInfo } from "../src/lib/telegram.js";
import { createFrequentWebhookCheck, createWeeklyWebhookCheck } from "../src/lib/webhook-health.js";

const URL = "https://bot.example/telegram/webhook";
const NOW = Date.parse("2026-12-21T12:00:00+02:00");
const minutesAgo = (minutes: number) => Math.floor((NOW - minutes * 60_000) / 1000);

function harness(...infos: WebhookInfo[]) {
  const alerts: string[] = [];
  const check = createFrequentWebhookCheck({
    expectedUrl: URL,
    read: async () => ({ ok: true, result: infos.shift() }),
    alert: async (text) => { alerts.push(text); return true; },
  });
  return { alerts, check };
}

test("a delivery error 5 minutes ago with pending updates alerts by category, without Telegram's text", async () => {
  const { alerts, check } = harness({ url: URL, pending_update_count: 4, last_error_date: minutesAgo(5), last_error_message: "Connection refused at 10.0.0.7" });
  await check(NOW);
  assert.equal(alerts.length, 1);
  assert.match(alerts[0], /eroare de livrare recentă/);
  assert.doesNotMatch(alerts[0], /Connection refused|10\.0\.0\.7/);
});

test("a delivery error 2 hours ago does not alert from the frequent check", async () => {
  const { alerts, check } = harness({ url: URL, pending_update_count: 4, last_error_date: minutesAgo(120), last_error_message: "Connection refused" });
  await check(NOW);
  assert.deepEqual(alerts, []);
});

test("a webhook URL other than the expected one alerts", async () => {
  const { alerts, check } = harness({ url: "https://old.example/telegram/webhook", pending_update_count: 0 });
  await check(NOW);
  assert.equal(alerts.length, 1);
  assert.match(alerts[0], /URL greșit/);
});

test("a second problem the same day does not alert again", async () => {
  const { alerts, check } = harness(
    { url: "https://old.example/telegram/webhook", pending_update_count: 0 },
    { url: URL, pending_update_count: 4, last_error_date: minutesAgo(5), last_error_message: "Bad Gateway" },
  );
  await check(NOW);
  await check(NOW + 10 * 60_000);
  assert.equal(alerts.length, 1);
});

const DOWN: WebhookInfo = { url: "https://old.example/telegram/webhook", pending_update_count: 0 };
const FINE: WebhookInfo = { url: URL, pending_update_count: 0 };
const FAILED = undefined;

// One check every 10 minutes from `start`; returns the numbers (from 1) of the checks that alerted.
async function alertingChecks(infos: (WebhookInfo | undefined)[], start = NOW): Promise<number[]> {
  const alerts: string[] = [];
  let info: WebhookInfo | undefined;
  const alerted: number[] = [];
  const check = createFrequentWebhookCheck({
    expectedUrl: URL,
    read: async () => (info ? { ok: true, result: info } : { ok: false }),
    alert: async (text) => { alerts.push(text); return true; },
  });
  for (const [i, next] of infos.entries()) {
    info = next;
    const before = alerts.length;
    await check(start + i * 10 * 60_000);
    if (alerts.length > before) alerted.push(i + 1);
  }
  return alerted;
}

test("after three clean checks in a row the next problem alerts again the same day", async () => {
  assert.deepEqual(await alertingChecks([DOWN, FINE, FINE, FINE, DOWN]), [1, 5]);
});

test("each recovery of three clean checks arms the alert again", async () => {
  assert.deepEqual(await alertingChecks([DOWN, FINE, FINE, FINE, DOWN, FINE, FINE, FINE, DOWN]), [1, 5, 9]);
});

test("a delivery error that returns after three clean checks alerts again", async () => {
  const erroredAt = (check: number): WebhookInfo => ({
    url: URL, pending_update_count: 4, last_error_message: "Bad Gateway",
    last_error_date: (NOW + (check - 1) * 10 * 60_000 - 60_000) / 1000,
  });
  assert.deepEqual(await alertingChecks([erroredAt(1), FINE, FINE, FINE, erroredAt(5)]), [1, 5]);
});

test("a problem that returns before three clean checks in a row does not alert again", async () => {
  assert.deepEqual(await alertingChecks([DOWN, FINE, FINE, DOWN, FINE, FINE, DOWN]), [1]);
});

test("one lasting outage alerts once per local day", async () => {
  const beforeMidnight = Date.parse("2026-12-21T23:40:00+02:00");
  assert.deepEqual(await alertingChecks([DOWN, DOWN, DOWN, DOWN, DOWN], beforeMidnight), [1, 3]);
});

test("a failed read does not count as a clean check", async () => {
  assert.deepEqual(await alertingChecks([DOWN, FINE, FINE, FAILED, DOWN]), [1]);
});

test("a failed read does not count as a problem or break the clean checks in a row", async () => {
  assert.deepEqual(await alertingChecks([DOWN, FINE, FAILED, FINE, FINE, DOWN]), [1, 6]);
  assert.deepEqual(await alertingChecks([FAILED, FAILED]), []);
});

// Updates still wait, but the last delivery error is over 15 minutes old.
const STALE: WebhookInfo = {
  url: URL, pending_update_count: 3, last_error_date: minutesAgo(60), last_error_message: "Bad Gateway",
};

test("one outage with a retry every 60 minutes and updates waiting alerts once that day", async () => {
  // 6 hours of checks; the error date moves only when Telegram retries.
  const checks = Array.from({ length: 36 }, (_, i): WebhookInfo => ({
    ...STALE, last_error_date: (NOW + Math.floor(i / 6) * 60 * 60_000 - 60_000) / 1000,
  }));
  assert.deepEqual(await alertingChecks(checks), [1]);
});

test("an old error with updates waiting counts neither as clean nor as a problem", async () => {
  assert.deepEqual(await alertingChecks([DOWN, FINE, FINE, STALE, DOWN]), [1]);
  assert.deepEqual(await alertingChecks([DOWN, FINE, STALE, FINE, FINE, DOWN]), [1, 6]);
});

test("an old error with nothing waiting counts as clean", async () => {
  const recovered: WebhookInfo = { ...STALE, pending_update_count: 0 };
  assert.deepEqual(await alertingChecks([DOWN, recovered, recovered, recovered, DOWN]), [1, 5]);
});

// Checks at the given seconds after NOW; returns how many alerted.
async function alertsAt(...checks: [number, WebhookInfo][]): Promise<number> {
  const { alerts, check } = harness(...checks.map(([, info]) => info));
  for (const [seconds] of checks) await check(NOW + seconds * 1000);
  return alerts.length;
}

test("two clean checks inside the same 10 minutes count once", async () => {
  // A slow tick lands 5 seconds after the one at minute 20.
  assert.equal(await alertsAt([0, DOWN], [600, FINE], [1200, FINE], [1205, FINE], [1800, DOWN]), 1);
});

test("clean checks a little under 10 minutes apart still count one each", async () => {
  assert.equal(await alertsAt([0, DOWN], [640, FINE], [1202, FINE], [1800, FINE], [2400, DOWN]), 2);
});

const READ_FAILED = "⚠️ Verificare webhook: nu am putut citi starea de la Telegram.";
const DAY = 24 * 60;
// The weekly check reads the real clock, so error ages count back from now.
const errorAged = (minutes: number): WebhookInfo => ({
  url: URL, pending_update_count: 0, last_error_message: "Connection refused at 10.0.0.7",
  last_error_date: Math.floor((Date.now() - minutes * 60_000) / 1000),
});

async function weekly(t: TestContext, response: { ok: boolean; result?: WebhookInfo }) {
  const alerts: string[] = [];
  const log = t.mock.method(console, "log", () => {});
  await createWeeklyWebhookCheck({
    expectedUrl: URL,
    read: async () => response,
    alert: async (text) => { alerts.push(text); },
  })();
  return { alerts, logs: log.mock.calls.map((call) => call.arguments.join(" ")) };
}
const weeklyInfo = (t: TestContext, info: WebhookInfo) => weekly(t, { ok: true, result: info });

test("weekly: a failed read alerts that the state could not be read", async (t) => {
  const { alerts, logs } = await weekly(t, { ok: false, result: { url: URL } });
  assert.deepEqual(alerts, [READ_FAILED]);
  assert.deepEqual(logs, []);
});

test("weekly: an empty read alerts that the state could not be read", async (t) => {
  const { alerts, logs } = await weekly(t, { ok: true });
  assert.deepEqual(alerts, [READ_FAILED]);
  assert.deepEqual(logs, []);
});

test("weekly: a queue over 20 updates alerts", async (t) => {
  const { alerts } = await weeklyInfo(t, { url: URL, pending_update_count: 21 });
  assert.deepEqual(alerts, ["⚠️ Webhook Telegram: coadă la Telegram (21 update-uri în așteptare)"]);
});

test("weekly: a queue of exactly 20 updates does not alert", async (t) => {
  const { alerts } = await weeklyInfo(t, { url: URL, pending_update_count: 20 });
  assert.deepEqual(alerts, []);
});

test("weekly: a delivery error under 3 days old alerts with nothing pending, without Telegram's text", async (t) => {
  const { alerts } = await weeklyInfo(t, errorAged(3 * DAY - 60));
  assert.deepEqual(alerts, ["⚠️ Webhook Telegram: eroare de livrare recentă"]);
});

test("weekly: a delivery error older than 3 days does not alert", async (t) => {
  const { alerts } = await weeklyInfo(t, errorAged(3 * DAY + 60));
  assert.deepEqual(alerts, []);
});

test("weekly: a wrong webhook URL alerts", async (t) => {
  const { alerts } = await weeklyInfo(t, { url: "https://old.example/telegram/webhook", pending_update_count: 0 });
  assert.deepEqual(alerts, ["⚠️ Webhook Telegram: URL greșit"]);
});

test("weekly: a missing webhook URL alerts", async (t) => {
  const { alerts } = await weeklyInfo(t, { url: "", pending_update_count: 0 });
  assert.deepEqual(alerts, ["⚠️ Webhook Telegram: URL lipsă"]);
});

test("weekly: a healthy webhook sends no alert and logs OK", async (t) => {
  const { alerts, logs } = await weeklyInfo(t, { url: URL, pending_update_count: 0 });
  assert.deepEqual(alerts, []);
  assert.deepEqual(logs, ["[webhook-check] OK"]);
});
