import assert from "node:assert/strict";
import { beforeEach, mock, test } from "node:test";
import { autoReminder } from "../src/jobs/auto-reminder.js";
import { morningSummary } from "../src/jobs/morning-summary.js";
import { processCommands } from "../src/jobs/process-commands.js";
import { todaysSession } from "../src/lib/last-read.js";
import { tomorrowInTz } from "../src/lib/tz.js";

// O citire care eșuează nu devine „niciun antrenament" sau „0 confirmați".
Object.assign(process.env, {
  SUPABASE_URL: "http://supabase.invalid", SUPABASE_SERVICE_ROLE_KEY: "test-fara-cheie",
  TELEGRAM_BOT_TOKEN: "fake-token", TELEGRAM_ADMIN_CHAT_IDS: "17", TELEGRAM_GROUP_CHAT_ID: "-100",
});

const TABLES = ["training_sessions", "attendance", "telegram_training_members"];
const down = new Set<string>();
const sent: { chat: string; text: string }[] = [];
const finished: { p_ok: boolean; p_result: string }[] = [];
const logged: string[] = [];
let status = "scheduled";
let queue: { id: string; action: string; status: string; payload: null }[] = [];

for (const method of ["log", "warn"] as const) mock.method(console, method, () => {});
mock.method(console, "error", (line: string) => { logged.push(String(line)); });

globalThis.fetch = async (input, init) => {
  const url = decodeURIComponent(String(input instanceof Request ? input.url : input));
  if (url.includes("api.telegram.org")) {
    const body = JSON.parse(String(init?.body));
    sent.push({ chat: String(body.chat_id), text: String(body.text) });
    return Response.json({ ok: true, result: { message_id: 1 } });
  }
  const path = new URL(url).pathname.split("/").at(-1)!;
  if (down.has(path)) return Response.json({ code: "57014", message: "detaliu ascuns" }, { status: 500 });
  if (path === "bot_claim_actions") return Response.json(queue.splice(0, 1));
  if (path === "bot_finish_action") { finished.push(JSON.parse(String(init?.body))); return Response.json(null); }
  if (path === "training_sessions") {
    return Response.json([{ id: "s1", session_date: tomorrowInTz(), starts_at: "06:30:00", location: "Parc", status }]);
  }
  if (path === "attendance") return Response.json([{ member_id: "m1", response: "yes", member: { full_name: "Ana" } }]);
  if (path === "telegram_training_members") {
    return Response.json([{ id: "m1", full_name: "Ana" }, { id: "m2", full_name: "Barbu" }]);
  }
  return Response.json(null);
};

beforeEach(() => {
  down.clear();
  sent.length = 0;
  finished.length = 0;
  logged.length = 0;
  status = "scheduled";
  queue = [];
});

for (const table of TABLES) {
  test(`rezumatul de dimineață nu spune nimic despre zi când citirea din ${table} eșuează`, async () => {
    down.add(table);
    const result = await morningSummary("2027-02-02");
    assert.deepEqual(sent, []);
    assert.equal(result.ok, false);
    assert.match(result.detail ?? "", /^citirea bazei a eșuat \(cod [0-9a-f]{8}\)$/);
  });

  test(`reminderul automat nu trimite nimic în grup când citirea din ${table} eșuează`, async () => {
    down.add(table);
    const result = await autoReminder(6, "2027-02-02");
    assert.deepEqual(sent, []);
    assert.equal(result.ok, false);
    assert.match(result.detail ?? "", /^citirea bazei a eșuat \(cod [0-9a-f]{8}\)$/);
  });

  test(`reminderul cerut din admin nu pleacă și spune de ce când citirea din ${table} eșuează`, async () => {
    down.add(table);
    queue = [{ id: "a1", action: "send_reminder", status: "pending", payload: null }];
    await processCommands();
    assert.deepEqual(sent.filter((m) => m.chat === "-100"), []);
    assert.equal(finished[0].p_ok, false);
    assert.match(finished[0].p_result, /citirea bazei a eșuat \(cod [0-9a-f]{8}\)/);
  });
}

test("rezumatul unei zile anulate spune că antrenamentul e anulat", async () => {
  status = "cancelled";
  await morningSummary("2027-02-02");
  assert.match(sent[0].text, /ANULAT/);
});

test("reminderul din coadă pentru un antrenament anulat între timp nu pleacă, iar comanda spune de ce", async () => {
  status = "cancelled";
  queue = [{ id: "a1", action: "send_reminder", status: "pending", payload: null }];
  await processCommands();
  assert.deepEqual(sent.filter((m) => m.chat === "-100"), []);
  assert.equal(finished[0].p_ok, false);
  assert.match(finished[0].p_result, /antrenamentul de mâine e anulat/);
});

test("antrenamentul zilei: o citire eșuată se scrie în jurnal și nu înseamnă că azi nu e antrenament", async () => {
  const read = (await todaysSession("2027-02-02")).session;
  assert.equal(read?.id, "s1");
  down.add("training_sessions");
  assert.deepEqual((await todaysSession("2027-02-02")).session, read);
  assert.equal((await todaysSession("2027-02-03")).session, undefined);
  assert.ok(logged.some((line) => line.includes("schedule.today_session")));
  assert.ok(logged.every((line) => !line.includes("detaliu ascuns")));
});
