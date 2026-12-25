import { botFailure, failureRef } from "./lib/log.js";
import { organizerIds } from "./lib/organizers.js";
import { createAdminClient } from "./lib/supabase.js";
import { sendMessage } from "./lib/telegram.js";

// Throttled admin alert for vote-pipeline failures (max one DM / 10 min so a
// DB outage doesn't flood the admins).
let lastFailAlertAt = 0;
export async function voteFailureAlert(detail: string) {
  const now = Date.now();
  if (now - lastFailAlertAt < 10 * 60_000) return;
  lastFailAlertAt = now;
  const { alertAdmins } = await import("./lib/notify.js");
  await alertAdmins(`⚠️ Problemă la înregistrarea voturilor: ${detail}. Telegram reîncearcă automat.`);
}

// Whether this delivery of an update may run the organizer's work.
export type UpdateClaim = () => Promise<boolean>;

// Telegram can deliver an update again, also after a restart. An organizer's
// update is written down once by its update_id in bot_seen_updates: the first
// organizerSafely call of the update claims it and the later calls of the same
// update (a private text passes up to three) reuse that answer. A member's
// update, a missing update_id or a missing table run as before the table.
export function updateClaim(updateId: number | undefined, fromId: number | undefined): UpdateClaim {
  let first: Promise<boolean> | undefined;
  return () => {
    if (first) return first.catch(() => false);
    first = claimUpdate(updateId, fromId);
    return first;
  };
}

async function claimUpdate(updateId: number | undefined, fromId: number | undefined): Promise<boolean> {
  if (updateId === undefined || fromId === undefined || !organizerIds().includes(fromId)) return true;
  const { error } = await createAdminClient().from("bot_seen_updates").insert({ update_id: updateId });
  if (!error) return true;
  if (error.code === "23505") return false;
  if (error.code === "42P01" || error.code === "PGRST205") return true;
  throw error;
}

// The organizers' private chat is never retried by Telegram: a failure there
// is logged and told to the organizer, who simply taps or writes again.
// Redelivering a Confirm would only answer "E deja făcut". The organizer gets
// the log's code, never the error text. A claim that fails runs nothing and is
// reported the same way. Answers false only for an update already seen.
export async function organizerSafely(chatId: number, claim: UpdateClaim, work: () => Promise<void>): Promise<boolean> {
  const started = performance.now();
  let fresh = true;
  try {
    fresh = await claim();
    if (fresh) await work();
  } catch (err) {
    const ref = failureRef("control.handle_action", "bot", started, err);
    const sendStarted = performance.now();
    try {
      await sendMessage(chatId, `⚠️ Nu s-a putut face acum (cod ${ref}). Încearcă din nou.`);
    } catch (sendErr) {
      botFailure("control.report_error", "telegram", sendStarted, sendErr);
    }
  }
  return fresh;
}
