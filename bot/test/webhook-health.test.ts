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
    alert: async (text) => { alerts.push(text); },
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
