import assert from "node:assert/strict";
import { beforeEach, mock, test } from "node:test";
import { sendPoll } from "../src/jobs/send-poll.js";
import { redrawStalePolls } from "../src/jobs/stale-polls.js";
import { realPorts, runQueuedNotice } from "../src/jobs/day-ops.js";
import { tomorrowInTz } from "../src/lib/tz.js";
import { handleUpdate } from "../src/webhook.js";

// O copie de sondaj care nu e cea salvată: un vot pe ea cât ziua e anulată o
// arată ANULAT, iar când ziua revine copia trebuie să revină și ea.
Object.assign(process.env, {
  SUPABASE_URL: "http://supabase.invalid", SUPABASE_SERVICE_ROLE_KEY: "test-fara-cheie",
  TELEGRAM_BOT_TOKEN: "fake-token", TELEGRAM_ADMIN_CHAT_IDS: "17", TELEGRAM_GROUP_CHAT_ID: "-100",
});
for (const method of ["log", "warn", "error"] as const) mock.method(console, method, () => {});

const row = {
  id: "s0", session_date: tomorrowInTz(), starts_at: "06:30:00", location: "Parc",
  status: "scheduled", poll_message_id: null as number | null, poll_stale: false, poll_wording: null,
};
let message = 300;
let sendTimesOut = false;
let saveDown = false;
const shown = new Map<number, { text: string; buttons: string[] }>();

globalThis.fetch = async (input, init) => {
  const url = decodeURIComponent(String(input instanceof Request ? input.url : input));
  const body = init?.body ? JSON.parse(String(init.body)) : null;
  if (url.includes("api.telegram.org")) {
    const show = (id: number) => shown.set(id, {
      text: body.text,
      buttons: (body.reply_markup?.inline_keyboard ?? []).flat()
        .map((b: { callback_data?: string }) => b.callback_data).filter((d: string) => d?.startsWith("att:")),
    });
    if (url.endsWith("/editMessageText")) show(body.message_id);
    if (url.endsWith("/sendMessage") && String(body.chat_id) === "-100") {
      const id = ++message;
      show(id);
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
      if (saveDown && "poll_message_id" in body) return Response.json({ message: "down" }, { status: 503 });
      Object.assign(row, body);
      return Response.json([]);
    }
    if (url.includes("poll_message_id=not.is.null") && !row.poll_message_id) return Response.json([]);
    return Response.json([{ ...row }]);
  }
  if (path === "members") return Response.json([{ id: "m1", bot_dm_enabled: false }]);
  return Response.json([]);
};

let tests = 0;
beforeEach(() => {
  Object.assign(row, { id: `s${++tests}`, status: "scheduled", poll_message_id: null, poll_stale: false });
  sendTimesOut = false;
  saveDown = false;
  shown.clear();
});

const tap = (id: number) => handleUpdate({
  update_id: id,
  callback_query: {
    id: "q", from: { id: 5, first_name: "Ana" }, data: `att:yes:${row.id}`,
    message: { message_id: id, chat: { id: -100, type: "supergroup" } },
  },
});
const ticks = async () => { for (let i = 0; i < 3; i++) await redrawStalePolls(); };
function assertOpen(id: number) {
  assert.doesNotMatch(shown.get(id)!.text, /ANULAT/);
  assert.deepEqual(shown.get(id)!.buttons, [`att:yes:${row.id}`, `att:no:${row.id}`]);
}

test("trimitere fără răspuns, anulare, vot, reactivare: copia își recapătă butoanele", async () => {
  sendTimesOut = true;
  await sendPoll();
  const copy = message;
  row.status = "cancelled";
  await tap(copy);
  assert.match(shown.get(copy)!.text, /ANULAT/);
  row.status = "scheduled";
  await ticks();
  assertOpen(copy);
});

test("sondajul vechi de după o repetare: după anulare și reactivare are iar butoane", async () => {
  await sendPoll();
  const older = message;
  await sendPoll({ force: true });
  const newer = message;
  row.status = "cancelled";
  await redrawStalePolls();
  await tap(older);
  assert.match(shown.get(older)!.text, /ANULAT/);
  row.status = "scheduled";
  await runQueuedNotice({ action: "reactivate_session", payload: { data: row.session_date } }, realPorts());
  assertOpen(older);
  assertOpen(newer);
});

// Fără nimic ținut minte (repornire), butoanele rămân: un vot o redesenează.
test("o copie redesenată ANULAT de un vot își păstrează butoanele", async () => {
  sendTimesOut = true;
  await sendPoll();
  row.status = "cancelled";
  await tap(message);
  assert.equal(shown.get(message)!.buttons.length, 2);
});

test("copia pe care id-ul ajunge mai târziu devine sondajul zilei și își pierde butoanele cât e anulat", async () => {
  saveDown = true;
  await sendPoll();
  const poll = message; // anunțul de anulare primește și el un număr de mesaj
  row.status = "cancelled";
  await tap(message);
  saveDown = false;
  await ticks();
  assert.equal(row.poll_message_id, poll);
  assert.deepEqual(shown.get(poll)!.buttons, []);
});

test("repetare cu id nesalvat, anulare pe cel vechi, id-ul scris apoi de tic: la reactivare și cel vechi are butoane", async () => {
  await sendPoll();
  const old = message;
  await new Promise((resolve) => setTimeout(resolve, 10));
  saveDown = true;
  await sendPoll({ force: true });
  const repeat = message;
  assert.equal(row.poll_message_id, old);
  row.status = "cancelled";
  await realPorts().redrawPoll(row.session_date);
  assert.match(shown.get(old)!.text, /ANULAT/);
  saveDown = false;
  await ticks();
  assert.equal(row.poll_message_id, repeat);
  row.status = "scheduled";
  await ticks();
  assertOpen(repeat);
  assertOpen(old);
});

test("sondajul lăsat ANULAT și înlocuit înainte să fie redesenat revine și el", async () => {
  await sendPoll();
  const older = message;
  row.status = "cancelled";
  await redrawStalePolls();
  await tap(older);
  assert.deepEqual(shown.get(older)!.buttons, []);
  row.status = "scheduled";
  await sendPoll({ force: true }); // „trimite acum” citit înaintea ticului
  await ticks();
  assertOpen(older);
});
