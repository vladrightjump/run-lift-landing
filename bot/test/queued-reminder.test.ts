import assert from "node:assert/strict";
import { beforeEach, mock, test } from "node:test";
import { processCommands } from "../src/jobs/process-commands.js";
import { fmtDate } from "../src/lib/format.js";
import { shiftLocalDate, todayInTz, tomorrowInTz } from "../src/lib/tz.js";

// Reminderul din coadă e pentru antrenamentul care era „mâine" când a fost cerut,
// nu pentru cel de a doua zi după ce coada se citește.
Object.assign(process.env, {
  SUPABASE_URL: "http://supabase.invalid", SUPABASE_SERVICE_ROLE_KEY: "test-fara-cheie",
  TELEGRAM_BOT_TOKEN: "fake-token", TELEGRAM_ADMIN_CHAT_IDS: "17", TELEGRAM_GROUP_CHAT_ID: "-100",
});
for (const method of ["log", "warn", "error"] as const) mock.method(console, method, () => {});

const sent: { chat: string; text: string }[] = [];
const finished: { p_ok: boolean; p_result: string }[] = [];
const asked: string[] = [];
let queue: Record<string, unknown>[] = [];
let status = "scheduled";
let startsAt: string | undefined;

globalThis.fetch = async (input, init) => {
  const url = decodeURIComponent(String(input instanceof Request ? input.url : input));
  if (url.includes("api.telegram.org")) {
    const body = JSON.parse(String(init?.body));
    sent.push({ chat: String(body.chat_id), text: String(body.text) });
    return Response.json({ ok: true, result: { message_id: 1 } });
  }
  const path = new URL(url).pathname.split("/").at(-1)!;
  if (path === "bot_claim_actions") return Response.json(queue.splice(0, 1));
  if (path === "bot_finish_action") { finished.push(JSON.parse(String(init?.body))); return Response.json(null); }
  if (path === "training_sessions") {
    const day = /session_date=eq\.(\d{4}-\d{2}-\d{2})/.exec(url)![1];
    asked.push(day);
    return Response.json([{ id: `t-${day}`, status, starts_at: startsAt }]);
  }
  if (path === "telegram_training_members") return Response.json([{ id: "m1", full_name: "Ana" }]);
  return Response.json([]);
};

beforeEach(() => {
  sent.length = 0;
  finished.length = 0;
  asked.length = 0;
  status = "scheduled";
  startsAt = undefined;
});

const request = async (daysAgo: number) => {
  const created_at = new Date(Date.now() - daysAgo * 24 * 3_600_000).toISOString();
  queue = [{ id: "a1", action: "send_reminder", status: "pending", payload: null, created_at }];
  await processCommands();
};
const toGroup = () => sent.filter((m) => m.chat === "-100");

test("cerut azi: pentru antrenamentul de mâine", async () => {
  await request(0);
  assert.deepEqual(asked, [tomorrowInTz()]);
  assert.equal(toGroup().length, 1);
});

test("cerut ieri: pentru antrenamentul de azi, care era „mâine” atunci", async () => {
  await request(1);
  assert.deepEqual(asked, [todayInTz()]);
  assert.equal(toGroup().length, 1);
});

test("cerut ieri pentru un antrenament anulat între timp: comanda spune că cel de azi e anulat", async () => {
  status = "cancelled";
  await request(1);
  assert.deepEqual(toGroup(), []);
  assert.equal(finished[0].p_result, "antrenamentul de azi e anulat; reminderul n-a plecat");
});

test("ziua cerută a trecut: reminderul nu pleacă, iar comanda spune de ce", async () => {
  await request(2);
  assert.deepEqual(toGroup(), []);
  assert.equal(finished[0].p_ok, false);
  const day = shiftLocalDate(todayInTz(), -1);
  assert.equal(finished[0].p_result, `antrenamentul cerut era pe ${fmtDate(day)}, zi care a trecut; reminderul n-a plecat`);
});

for (const [clock, goes] of [["05:00", true], ["07:00", false]] as const) {
  test(`cerut ieri, citit la ${clock} la un antrenament de 06:30: ${goes ? "pleacă" : "nu pleacă și spune de ce"}`, async (t) => {
    t.mock.timers.enable({ apis: ["Date"], now: Date.parse(`2027-03-10T${clock}:00+02:00`) });
    startsAt = "06:30:00";
    await request(1);
    assert.equal(toGroup().length, goes ? 1 : 0);
    assert.equal(finished[0].p_ok, goes);
    if (!goes) assert.equal(finished[0].p_result, "antrenamentul de azi a început; reminderul n-a plecat");
  });
}
