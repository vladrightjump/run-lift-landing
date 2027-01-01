import type { WebhookInfo } from "./telegram.js";
import { ymdInTz } from "./tz.js";

const QUEUE_LIMIT = 20;
const WEEKLY_ERROR_MS = 3 * 86_400_000;
const FREQUENT_ERROR_MS = 15 * 60_000;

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

// Runs every 10 minutes and alerts at most once per local day. A failed read
// is left to the weekly check.
export function createFrequentWebhookCheck(deps: {
  expectedUrl: string | null;
  read: () => Promise<{ ok: boolean; result?: WebhookInfo }>;
  alert: (text: string) => Promise<void>;
}) {
  let alertedOn: string | null = null;
  return async (now: number): Promise<void> => {
    const day = ymdInTz(new Date(now));
    if (alertedOn === day) return;
    const info = await deps.read();
    if (!info.ok || !info.result) return;
    const probs = webhookProblems(info.result, deps.expectedUrl, now, true);
    if (!probs.length) return;
    alertedOn = day;
    await deps.alert(`⚠️ Webhook Telegram: ${probs.join("; ")}`);
  };
}

// Runs on Mondays: also counts the queue and delivery errors from the last days.
export function createWeeklyWebhookCheck(deps: {
  expectedUrl: string | null;
  read: () => Promise<{ ok: boolean; result?: WebhookInfo }>;
  alert: (text: string) => Promise<void>;
}) {
  return async (): Promise<void> => {
    const info = await deps.read();
    if (!info.ok || !info.result) {
      return deps.alert("⚠️ Verificare webhook: nu am putut citi starea de la Telegram.");
    }
    const probs = webhookProblems(info.result, deps.expectedUrl, Date.now(), false);
    if (probs.length) {
      await deps.alert(`⚠️ Webhook Telegram: ${probs.join("; ")}`);
    } else {
      console.log("[webhook-check] OK");
    }
  };
}
