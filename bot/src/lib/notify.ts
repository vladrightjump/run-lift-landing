import { sendMessage } from "./telegram.js";
import { organizerIds } from "./organizers.js";
import { observeTelegram } from "./log.js";
import { watchSend } from "./never-sent.js";

// False only when the message surely did not arrive: it never left, or Telegram
// refused it. A lost answer (timeout, broken connection, unreadable reply) or a
// 5xx counts as arrived: Telegram may have delivered it, and a second copy would
// flood the organizer.
async function mayHaveArrived(id: number, text: string): Promise<boolean> {
  const attempt = watchSend(() => sendMessage(id, text));
  try {
    const reply = await observeTelegram("alert.send_admin_dm", attempt.send, "unconfirmed");
    return reply.ok || !reply.error_code || reply.error_code >= 500;
  } catch {
    return !attempt.neverSent();
  }
}

// DMs every admin (TELEGRAM_ADMIN_CHAT_IDS). Best-effort; never throws.
// True when the alert may have reached at least one of them.
export async function alertAdmins(text: string): Promise<boolean> {
  const arrived = await Promise.all(organizerIds().map((id) => mayHaveArrived(id, text)));
  return arrived.includes(true);
}
