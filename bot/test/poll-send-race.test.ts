import assert from "node:assert/strict";
import { beforeEach, mock, test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { sendPoll } from "../src/jobs/send-poll.js";
import { redrawStalePolls } from "../src/jobs/stale-polls.js";
import { tomorrowInTz } from "../src/lib/tz.js";
import { handleUpdate } from "../src/webhook.js";

// Ziua se schimbă cât sondajul e pe drum: mesajul n-are încă id salvat, deci
// nici anularea, nici mutarea nu-l pot redesena atunci.
Object.assign(process.env, {
  SUPABASE_URL: "http://supabase.invalid", SUPABASE_SERVICE_ROLE_KEY: "test-fara-cheie",
  TELEGRAM_BOT_TOKEN: "fake-token", TELEGRAM_ADMIN_CHAT_IDS: "17", TELEGRAM_GROUP_CHAT_ID: "-100",
});
for (const method of ["log", "warn", "error"] as const) mock.method(console, method, () => {});

const row = {
  id: "s0", session_date: tomorrowInTz(), starts_at: "06:30:00", location: "Parc",
  status: "scheduled", poll_message_id: null as number | null, poll_stale: false, poll_wording: null,
};
let message = 70;
let polls = 0;
const edits: { message: number; text: string; buttons: string[] }[] = [];
// Telegram răspunde târziu la trimitere, sau deloc.
let holdSend: Promise<void> | null = null;
let sendTimesOut = false;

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
    if (url.endsWith("/sendMessage") && body.chat_id === "-100") {
      polls += 1;
      const id = ++message;
      await holdSend;
      if (sendTimesOut) throw new DOMException("timeout", "TimeoutError");
      return Response.json({ ok: true, result: { message_id: id } });
    }
    return Response.json({ ok: true, result: { message_id: 1 } });
  }
  const path = new URL(url).pathname.split("/").at(-1)!;
  if (path === "bot_config") {
    const config = { updated_at: "2026-12-01T00:00:00Z", training_time: "06:30", location: "Parc" };
    return Response.json(new Headers(init?.headers).get("accept")?.includes("object") ? config : [config]);
  }
  if (path === "training_sessions") {
    if (init?.method === "PATCH") {
      Object.assign(row, body);
      return Response.json([]);
    }
    if (url.includes("poll_message_id=not.is.null") && !row.poll_message_id) return Response.json([]);
    return Response.json([{ ...row }]);
  }
  if (path === "members") return Response.json([{ id: "m1", bot_dm_enabled: false }]);
  if (path === "attendance") return Response.json([]);
  return Response.json([]);
};

let tests = 0;
beforeEach(() => {
  Object.assign(row, { id: `s${++tests}`, status: "scheduled", starts_at: "06:30:00", location: "Parc", poll_message_id: null, poll_stale: false });
  edits.length = 0;
  polls = 0;
  holdSend = null;
  sendTimesOut = false;
});

// Sondajul pleacă, iar cât Telegram nu răspunde se întâmplă `meanwhile`.
async function sentWhile(meanwhile: () => unknown) {
  let release!: () => void;
  holdSend = new Promise((resolve) => { release = resolve; });
  const sending = sendPoll();
  await sleep(40);
  await meanwhile();
  release();
  assert.deepEqual(await sending, { ok: true, detail: "sent" });
}

const ticks = async () => {
  for (let i = 0; i < 3; i++) await redrawStalePolls();
};

for (const [name, change, check] of [
  ["anulată", { status: "cancelled" }, (text: string) => assert.match(text, /ANULAT/)],
  ["mutată la altă oră", { starts_at: "07:15:00" }, (text: string) => assert.match(text, /07:15/)],
  ["mutată în alt loc", { location: "Stadion" }, (text: string) => assert.match(text, /Stadion/)],
] as const) {
  test(`ziua ${name} cât sondajul se trimite ajunge în sondaj, o dată`, async () => {
    await sentWhile(async () => {
      await redrawStalePolls(); // ticul de atunci n-are ce redesena
      Object.assign(row, change);
    });
    await ticks();
    assert.equal(edits.length, 1);
    assert.equal(edits[0].message, row.poll_message_id);
    check(edits[0].text);
    assert.equal(edits[0].buttons.length === 0, row.status === "cancelled");
    assert.equal(polls, 1);
  });
}

test("ziua anulată și reactivată cât sondajul se trimite rămâne cum a plecat, fără editări", async () => {
  await sentWhile(() => {
    row.status = "cancelled";
    row.status = "scheduled";
  });
  await ticks();
  assert.deepEqual(edits, []);
  assert.equal(polls, 1);
});

test("trimitere rămasă fără răspuns, apoi anulare: un vot pe sondajul ajuns în grup îl arată ANULAT", async () => {
  sendTimesOut = true;
  assert.equal((await sendPoll()).ok, false);
  row.status = "cancelled";
  await handleUpdate({
    update_id: 1,
    callback_query: {
      id: "q", from: { id: 5, first_name: "Ana" }, data: `att:yes:${row.id}`,
      message: { message_id: message, chat: { id: -100, type: "supergroup" } },
    },
  });
  assert.equal(edits.at(-1)?.message, message);
  assert.match(edits.at(-1)!.text, /ANULAT/);
  assert.equal(edits.at(-1)!.buttons.length, 2); // o copie își păstrează butoanele
  row.status = "scheduled";
  assert.equal((await sendPoll()).ok, false); // neconfirmat: tot un singur sondaj
  assert.equal(polls, 1);
});
