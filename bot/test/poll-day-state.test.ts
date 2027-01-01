import assert from "node:assert/strict";
import { beforeEach, mock, test } from "node:test";
import { redrawStalePolls } from "../src/jobs/stale-polls.js";
import { tomorrowInTz } from "../src/lib/tz.js";
import { handleUpdate } from "../src/webhook.js";

// O anulare și o reactivare făcute în admin înainte ca botul să le preia se
// șterg una pe alta: în coadă nu rămâne nimic, dar sondajul poate fi deja
// redesenat de un vot dintre ele.
Object.assign(process.env, {
  SUPABASE_URL: "http://supabase.invalid", SUPABASE_SERVICE_ROLE_KEY: "test-fara-cheie",
  TELEGRAM_BOT_TOKEN: "fake-token", TELEGRAM_ADMIN_CHAT_IDS: "17", TELEGRAM_GROUP_CHAT_ID: "-100",
});
for (const method of ["log", "warn", "error"] as const) mock.method(console, method, () => {});

const row = {
  id: "s1", session_date: tomorrowInTz(), starts_at: "06:30:00", location: "Parc",
  status: "scheduled", poll_message_id: 0, poll_stale: false, poll_wording: null,
};
const edits: { message: number; text: string; buttons: string[] }[] = [];
let afterVoteSaved = () => {};

globalThis.fetch = async (input, init) => {
  const url = decodeURIComponent(String(input instanceof Request ? input.url : input));
  const body = init?.body ? JSON.parse(String(init.body)) : null;
  if (url.includes("api.telegram.org")) {
    if (url.endsWith("/editMessageText")) {
      edits.push({
        message: body.message_id,
        text: body.text,
        buttons: (body.reply_markup?.inline_keyboard ?? []).flat().map((b: { callback_data?: string }) => b.callback_data),
      });
    }
    return Response.json({ ok: true, result: { message_id: 1 } });
  }
  const path = new URL(url).pathname.split("/").at(-1)!;
  if (path === "training_sessions") {
    if (init?.method === "PATCH") {
      Object.assign(row, body);
      return Response.json([]);
    }
    return Response.json(url.includes("poll_stale=eq.true") && !row.poll_stale ? [] : [row]);
  }
  if (path === "members") return Response.json([{ id: "m1", bot_dm_enabled: false }]);
  if (path === "attendance" && init?.method === "POST") afterVoteSaved();
  if (path === "attendance" && (init?.method ?? "GET") === "GET") {
    return Response.json([{ member_id: "m1", response: "yes", member: { full_name: "Ana" } }]);
  }
  return Response.json([]);
};

let message = 50;
beforeEach(() => {
  Object.assign(row, { status: "scheduled", poll_message_id: ++message, poll_stale: false });
  edits.length = 0;
  afterVoteSaved = () => {};
});

const vote = () => handleUpdate({
  update_id: message,
  callback_query: {
    id: "q", from: { id: 5, first_name: "Ana" }, data: "att:yes:s1",
    message: { message_id: row.poll_message_id, chat: { id: -100, type: "supergroup" } },
  },
});

function assertOpen() {
  const last = edits.at(-1)!;
  assert.doesNotMatch(last.text, /ANULAT/);
  assert.deepEqual(last.buttons.slice(0, 2), ["att:yes:s1", "att:no:s1"]);
}
function assertCancelled() {
  const last = edits.at(-1)!;
  assert.match(last.text, /ANULAT/);
  assert.deepEqual(last.buttons, []);
}

test("vot prins de o anulare, apoi reactivare fără comandă: sondajul își recapătă butoanele", async () => {
  afterVoteSaved = () => { row.status = "cancelled"; };
  await vote();
  assertCancelled();
  row.status = "scheduled";
  await redrawStalePolls();
  assertOpen();
});

test("răspuns de pe site redesenat în timpul anulării: sondajul revine odată cu ziua", async () => {
  Object.assign(row, { status: "cancelled", poll_stale: true });
  await redrawStalePolls();
  assertCancelled();
  row.status = "scheduled";
  await redrawStalePolls();
  assertOpen();
});

test("reactivare și anulare care se șterg: sondajul redeschis de un vot arată iar ANULAT", async () => {
  await vote();
  assertOpen();
  row.status = "cancelled";
  await redrawStalePolls();
  assertCancelled();
});

test("un sondaj care arată ziua cum e nu se mai editează la ticurile următoare", async () => {
  await vote();
  edits.length = 0;
  await redrawStalePolls();
  await redrawStalePolls();
  assert.deepEqual(edits, []);
});
