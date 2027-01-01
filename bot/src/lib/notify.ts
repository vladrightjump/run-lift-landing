import { sendMessage } from "./telegram.js";
import { organizerIds } from "./organizers.js";
import { observeTelegram } from "./log.js";

// No DNS answer or no connection: the request never left for Telegram.
const NEVER_SENT = new Set([
  "ENOTFOUND", "EAI_AGAIN", "ECONNREFUSED", "ENETUNREACH", "EHOSTUNREACH", "UND_ERR_CONNECT_TIMEOUT",
]);

// False only when the message surely did not arrive. A lost answer (timeout,
// broken connection, unreadable reply) counts as arrived: Telegram may have
// delivered it, and a second copy would flood the organizer.
async function mayHaveArrived(id: number, text: string): Promise<boolean> {
  let neverSent = false;
  const send = () => sendMessage(id, text).catch((error: { cause?: { code?: string } }) => {
    neverSent = NEVER_SENT.has(error.cause?.code ?? "");
    throw error;
  });
  try {
    return (await observeTelegram("alert.send_admin_dm", send, "unconfirmed")).ok;
  } catch {
    return !neverSent;
  }
}

// DMs every admin (TELEGRAM_ADMIN_CHAT_IDS). Best-effort; never throws.
// True when the alert may have reached at least one of them.
export async function alertAdmins(text: string): Promise<boolean> {
  const arrived = await Promise.all(organizerIds().map((id) => mayHaveArrived(id, text)));
  return arrived.includes(true);
}
