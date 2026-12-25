import { unreportedFailure } from "./lib/log.js";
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

// The organizers' private chat is never retried by Telegram: a failure there
// is logged and told to the organizer, who simply taps or writes again.
// Redelivering a Confirm would only answer "E deja făcut" (KTD5).
export async function organizerSafely(chatId: number, work: () => Promise<void>): Promise<void> {
  const started = performance.now();
  try {
    await work();
  } catch (err) {
    unreportedFailure("control.handle_action", started, err);
    try {
      await sendMessage(chatId, `⚠️ Nu s-a putut face acum (${String(err).slice(0, 200)}). Încearcă din nou.`);
    } catch (sendErr) {
      console.error("[control] could not report the error:", sendErr);
    }
  }
}
