import assert from "node:assert/strict";
import { beforeEach, mock, test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { realPorts, runQueuedNotice } from "../src/jobs/day-ops.js";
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
// Ce răspunde Telegram la editări; gol = le primește.
let refusal: { error_code: number; description: string; parameters?: { retry_after: number } } | "timeout" | null = null;
let tallyDown = false;
let sessionsDown = false;
let voters = ["Ana"];
// Următoarea citire a voturilor pentru sondaj rămâne în aer; răspunde cu voturile de atunci.
let holdTally: Promise<void> | null = null;
// La fel pentru citirea antrenamentului pentru sondaj.
let holdSession: Promise<void> | null = null;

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
    if (refusal === "timeout" && url.endsWith("/editMessageText")) throw new DOMException("timeout", "TimeoutError");
    if (refusal && refusal !== "timeout" && url.endsWith("/editMessageText")) {
      return Response.json({ ok: false, ...refusal }, { status: refusal.error_code });
    }
    return Response.json({ ok: true, result: { message_id: 1 } });
  }
  const path = new URL(url).pathname.split("/").at(-1)!;
  if (path === "training_sessions") {
    if (init?.method === "PATCH") {
      Object.assign(row, body);
      return Response.json([]);
    }
    if (sessionsDown) return Response.json({ message: "down" }, { status: 500 });
    if (holdSession && url.includes("poll_wording")) {
      const gate = holdSession;
      const seen = [{ ...row }];
      holdSession = null;
      await gate;
      return Response.json(seen);
    }
    return Response.json(url.includes("poll_stale=eq.true") && !row.poll_stale ? [] : [row]);
  }
  if (path === "members") return Response.json([{ id: "m1", bot_dm_enabled: false }]);
  if (path === "attendance" && init?.method === "POST") afterVoteSaved();
  if (path === "attendance" && (init?.method ?? "GET") === "GET") {
    if (tallyDown && url.includes("member:members")) return Response.json({ message: "down" }, { status: 500 });
    const rows = voters.map((name, i) => ({ member_id: `m${i + 1}`, response: "yes", member: { full_name: name } }));
    const gate = url.includes("member:members") ? holdTally : null;
    if (gate) {
      holdTally = null;
      await gate;
    }
    return Response.json(rows);
  }
  return Response.json([]);
};

let message = 50;
beforeEach(() => {
  Object.assign(row, { status: "scheduled", starts_at: "06:30:00", location: "Parc", poll_message_id: ++message, poll_stale: false });
  edits.length = 0;
  afterVoteSaved = () => {};
  refusal = null;
  tallyDown = false;
  sessionsDown = false;
  voters = ["Ana"];
  holdTally = null;
  holdSession = null;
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

for (const [name, failure] of [
  ["refuzată", { error_code: 500, description: "Internal Server Error" }],
  ["fără răspuns", "timeout"],
] as const) {
  test(`editarea ${name} la vot se reia până când Telegram o primește`, async () => {
    refusal = failure;
    await vote();
    await redrawStalePolls();
    refusal = null;
    edits.length = 0;
    await redrawStalePolls();
    assertOpen();
    await redrawStalePolls();
    assert.equal(edits.length, 1);
  });
}

test("un vot pe care sondajul nu l-a putut citi apare la un tic următor", async () => {
  tallyDown = true;
  await vote();
  assert.deepEqual(edits, []);
  tallyDown = false;
  await redrawStalePolls();
  assertOpen();
});

test("retry_after e respectat: nicio editare mai devreme", async () => {
  refusal = { error_code: 429, description: "Too Many Requests", parameters: { retry_after: 120 } };
  await vote();
  refusal = null;
  edits.length = 0;
  Object.assign(row, { poll_stale: true });
  await redrawStalePolls();
  assert.deepEqual(edits, []);
  tallyDown = true; // un vot necitit între timp nu scurtează așteptarea
  await vote();
  tallyDown = false;
  await redrawStalePolls();
  assert.deepEqual(edits, []);
  const later = Date.now() + 121_000;
  const clock = mock.method(Date, "now", () => later);
  await redrawStalePolls();
  clock.mock.restore();
  assert.equal(edits.length, 1);
  assertOpen();
});

test("după trei refuzuri sondajul se mai încearcă din jumătate în jumătate de oră", async () => {
  refusal = { error_code: 403, description: "Forbidden: bot was kicked from the supergroup chat" };
  await vote();
  Object.assign(row, { poll_stale: true });
  for (let i = 0; i < 10; i++) await redrawStalePolls();
  assert.equal(edits.length, 3);
  const start = Date.now();
  let minute = 0;
  const clock = mock.method(Date, "now", () => start + minute * 60_000);
  const at = async (m: number) => {
    minute = m;
    await redrawStalePolls();
    await redrawStalePolls();
    return edits.length;
  };
  assert.equal(await at(29), 3);
  assert.equal(await at(31), 4);
  refusal = null; // botul e iar în grup
  assert.equal(await at(62), 5);
  clock.mock.restore();
  assertOpen();
});

const redraw = () => realPorts().redrawPoll(row.session_date);

for (const [name, fail] of [
  ["zilei", async () => { sessionsDown = true; assert.ok(await redraw()); }],
  ["voturilor", async () => { tallyDown = true; await assert.rejects(redraw()); }],
] as const) {
  test(`redesenarea cu citirea ${name} eșuată se face la un tic următor, fără niciun vot înainte`, async () => {
    row.status = "cancelled";
    await fail();
    assert.deepEqual(edits, []);
    sessionsDown = tallyDown = false;
    await redrawStalePolls();
    assertCancelled();
    await redrawStalePolls();
    assert.equal(edits.length, 1);
  });
}

test("o mutare cu redesenarea necitită ajunge în sondaj", async () => {
  row.starts_at = "07:15:00";
  sessionsDown = true;
  await redraw();
  sessionsDown = false;
  await redrawStalePolls();
  assert.match(edits.at(-1)!.text, /07:15/);
});

test("anularea din admin cu starea necitită ajunge în sondaj", async () => {
  row.status = "cancelled";
  sessionsDown = true;
  const result = await runQueuedNotice({ action: "cancel_session", payload: { data: row.session_date } }, realPorts());
  assert.equal(result.ok, false);
  sessionsDown = false;
  await redrawStalePolls();
  assertCancelled();
});

for (const [name, newer] of [["refuzată", 500], ["primită", 0]] as const) {
  test(`o editare cu voturi vechi, primită după una ${name} cu voturi noi, nu rămâne în sondaj`, async () => {
    let release!: () => void;
    holdTally = new Promise((resolve) => { release = resolve; });
    row.poll_stale = true;
    const site = redrawStalePolls();
    await sleep(30);
    voters = ["Ana", "Barbu"];
    if (newer) refusal = { error_code: newer, description: "Internal Server Error" };
    await vote();
    refusal = null;
    release();
    await site;
    assert.doesNotMatch(edits.at(-1)!.text, /Barbu/);
    await redrawStalePolls();
    assert.match(edits.at(-1)!.text, /Barbu/);
  });
}

for (const [path, edit, change, shown] of [
  ["un vot", () => vote(), { starts_at: "07:15:00" }, /07:15/],
  ["o redesenare", () => redraw(), { location: "Stadion" }, /Stadion/],
] as const) {
  test(`${path} care a citit antrenamentul înainte de mutare nu lasă ora sau locul vechi în sondaj`, async () => {
    let release!: () => void;
    holdSession = new Promise((resolve) => { release = resolve; });
    const old = edit();
    await sleep(30);
    Object.assign(row, change);
    await redraw();
    release();
    await old;
    assert.doesNotMatch(edits.at(-1)!.text, shown);
    await redrawStalePolls();
    assert.match(edits.at(-1)!.text, shown);
    await redrawStalePolls();
    assert.equal(edits.length, 3);
  });
}
