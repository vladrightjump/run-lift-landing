import assert from "node:assert/strict";
import { test } from "node:test";
import type { WebhookInfo } from "../src/lib/telegram.js";
import { createFrequentWebhookCheck } from "../src/lib/webhook-health.js";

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
