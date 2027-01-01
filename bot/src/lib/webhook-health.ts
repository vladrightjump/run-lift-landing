import type { WebhookInfo } from "./telegram.js";
import { ymdInTz } from "./tz.js";

const QUEUE_LIMIT = 20;
const WEEKLY_ERROR_MS = 3 * 86_400_000;
const FREQUENT_ERROR_MS = 15 * 60_000;
const CLEAN_CHECKS_TO_REARM = 3;
const CLEAN_CHECK_SLOT_MS = 10 * 60_000;

export function expectedWebhookUrl(): string | null {
  const base = process.env.PUBLIC_URL;
  return base ? base.replace(/\/$/, "") + "/telegram/webhook" : null;
}

// Problems by category only: Telegram's own error text stays out of the alert.
// The frequent check looks only at what stops delivery now: a wrong URL, or a
// fresh delivery error while updates wait.
function webhookProblems(info: WebhookInfo, expectedUrl: string | null, now: number, frequent: boolean): string[] {
  const probs: string[] = [];
  if (expectedUrl && info.url !== expectedUrl) {
    probs.push(info.url ? "URL greșit" : "URL lipsă");
  }
  const pending = info.pending_update_count ?? 0;
  if (!frequent && pending > QUEUE_LIMIT) {
    probs.push(`coadă la Telegram (${pending} update-uri în așteptare)`);
  }
  if (info.last_error_message && info.last_error_date) {
    const age = now - info.last_error_date * 1000;
    if (frequent ? age < FREQUENT_ERROR_MS && pending > 0 : age < WEEKLY_ERROR_MS) {
      probs.push("eroare de livrare recentă");
    }
  }
  return probs;
}

// Runs every 10 minutes. A lasting problem alerts once per local day; after
// three clean checks in a row the next one alerts again, the same day too. An
// alert that reached nobody is sent again by the next check that finds a
// problem. A failed read changes nothing and is left to the weekly check. So does
// an old error with updates still waiting: Telegram may not have retried yet. A
// slow tick can run its check just before the next one's, so each 10 minutes of
// the clock counts one clean check.
export function createFrequentWebhookCheck(deps: {
  expectedUrl: string | null;
  read: () => Promise<{ ok: boolean; result?: WebhookInfo }>;
  alert: (text: string) => Promise<boolean>;
}) {
  let alertedOn: string | null = null;
  let cleanInARow = 0;
  let cleanSlot: number | null = null;
  return async (now: number): Promise<void> => {
    const info = await deps.read();
    if (!info.ok || !info.result) return;
    const probs = webhookProblems(info.result, deps.expectedUrl, now, true);
    if (!probs.length) {
      const slot = Math.floor(now / CLEAN_CHECK_SLOT_MS);
      const stillWaiting = info.result.last_error_date && (info.result.pending_update_count ?? 0) > 0;
      if (stillWaiting || slot === cleanSlot) return;
      cleanSlot = slot;
      cleanInARow += 1;
      if (cleanInARow >= CLEAN_CHECKS_TO_REARM) alertedOn = null;
      return;
    }
    cleanInARow = 0;
    const day = ymdInTz(new Date(now));
    if (alertedOn === day) return;
    // Marked before the send, so a check that runs meanwhile stays quiet.
    alertedOn = day;
    if (!await deps.alert(`⚠️ Webhook Telegram: ${probs.join("; ")}`)) alertedOn = null;
  };
}

// Runs on Mondays: also counts the queue and delivery errors from the last days.
export function createWeeklyWebhookCheck(deps: {
  expectedUrl: string | null;
  read: () => Promise<{ ok: boolean; result?: WebhookInfo }>;
  alert: (text: string) => Promise<unknown>;
}) {
  return async (): Promise<void> => {
    const info = await deps.read();
    if (!info.ok || !info.result) {
      await deps.alert("⚠️ Verificare webhook: nu am putut citi starea de la Telegram.");
      return;
    }
    const probs = webhookProblems(info.result, deps.expectedUrl, Date.now(), false);
    if (probs.length) {
      await deps.alert(`⚠️ Webhook Telegram: ${probs.join("; ")}`);
    } else {
      console.log("[webhook-check] OK");
    }
  };
}
