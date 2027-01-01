import assert from "node:assert/strict";
import { beforeEach, mock, test, type TestContext } from "node:test";
import { setImmediate as nextTurn } from "node:timers/promises";
import { processCommands } from "../src/jobs/process-commands.js";
import { sendPoll } from "../src/jobs/send-poll.js";
import { redrawStalePolls } from "../src/jobs/stale-polls.js";
import { realPorts } from "../src/jobs/day-ops.js";
import { handleControlCallback, type ControlDeps } from "../src/control.js";
import { DraftStore } from "../src/lib/drafts.js";
import { fmtDate } from "../src/lib/format.js";
import { shiftLocalDate, todayInTz, tomorrowInTz } from "../src/lib/tz.js";

// Sondajul pe drum: un singur sondaj pe zi odată, răspunsul întârziat al lui
// Telegram și id-ul pe care baza nu l-a primit.
Object.assign(process.env, {
  SUPABASE_URL: "http://supabase.invalid", SUPABASE_SERVICE_ROLE_KEY: "test-fara-cheie",
  TELEGRAM_BOT_TOKEN: "fake-token", TELEGRAM_ADMIN_CHAT_IDS: "17", TELEGRAM_GROUP_CHAT_ID: "-100",
});
for (const method of ["log", "warn", "error"] as const) mock.method(console, method, () => {});
// Termenele cererilor, de o sută de ori mai scurte: 10 s țin 100 ms.
const realTimeout = AbortSignal.timeout.bind(AbortSignal);
mock.method(AbortSignal, "timeout", (ms: number) => realTimeout(ms / 100));

type Row = {
  id: string; session_date: string; starts_at: string; location: string;
  status: string; poll_message_id: number | null; poll_stale: boolean; poll_wording: unknown;
};
let row: Row | null = null;
let inserted = 0;
let saveDown = false;
let message = 200;
let polls = 0;
let queue: Record<string, unknown>[] = [];
const finished: { p_ok: boolean; p_result: string }[] = [];
const edits: { message: number; text: string }[] = [];
const alerts: string[] = [];
// Telegram primește trimiterea și răspunde abia când e lăsat.
let holdSend: Promise<void> | null = null;
let onSilentRead: (() => Promise<unknown>) | null = null;

const freshRow = (day: string): Row => ({
  id: `s-${++inserted}`, session_date: day, starts_at: "06:30:00", location: "Parc",
  status: "scheduled", poll_message_id: null, poll_stale: false, poll_wording: null,
});

globalThis.fetch = async (input, init) => {
  const url = decodeURIComponent(String(input instanceof Request ? input.url : input));
  const body = init?.body ? JSON.parse(String(init.body)) : null;
  if (url.includes("api.telegram.org")) {
    if (url.endsWith("/editMessageText")) edits.push({ message: body.message_id, text: body.text });
    if (url.endsWith("/sendMessage")) {
      if (String(body.chat_id) !== "-100") alerts.push(body.text);
      else {
        polls += 1;
        const id = ++message;
        const pending = holdSend;
        if (pending) {
          await new Promise<void>((resolve, reject) => {
            init?.signal?.addEventListener("abort", () => reject(new DOMException("timeout", "TimeoutError")));
            void pending.then(resolve);
          });
        }
        return Response.json({ ok: true, result: { message_id: id } });
      }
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
      if (saveDown) return Response.json({ message: "down" }, { status: 503 });
      Object.assign(row!, body);
      return Response.json([]);
    }
    if (init?.method === "POST") {
      row = { ...freshRow(body.session_date), ...body };
      return Response.json({ id: row!.id }, { status: 201 });
    }
    if (url.includes("poll_message_id=not.is.null") && !row?.poll_message_id) return Response.json([]);
    return Response.json(row ? [{ ...row }] : []);
  }
  if (path === "telegram_training_members") {
    const meanwhile = onSilentRead;
    onSilentRead = null;
    await meanwhile?.();
  }
  if (path === "bot_claim_actions") return Response.json(queue.splice(0, 1));
  if (path === "bot_finish_action") { finished.push(body); return Response.json(null); }
  return Response.json([]);
};

beforeEach(() => {
  row = freshRow(tomorrowInTz());
  saveDown = false;
  polls = 0;
  queue = [];
  holdSend = null;
  onSilentRead = null;
  finished.length = 0;
  edits.length = 0;
  alerts.length = 0;
});

const pause = (ms: number) => new Promise((resolve) => realTimeout(ms).addEventListener("abort", resolve));
// Lasă Telegram să primească trimiterea, dar nu să răspundă.
function held() {
  let release!: () => void;
  holdSend = new Promise((resolve) => { release = resolve; });
  return release;
}
const command = (action: string, daysAgo = 0) => ({
  id: "a1", action, status: "pending", payload: null,
  created_at: new Date(Date.now() - daysAgo * 24 * 3_600_000).toISOString(),
});
const ticks = async () => { for (let i = 0; i < 3; i++) await redrawStalePolls(); };

// Cardul /sondaj, confirmat de organizator, cu baza și grupul adevărate.
async function confirmSondaj() {
  const drafts = new DraftStore();
  const said: string[] = [];
  const deps: ControlDeps = {
    ports: realPorts(), organizers: [17], drafts,
    tg: {
      send: async (_chat, text) => { said.push(text); return 1; },
      edit: async (_chat, _id, text) => { said.push(text); },
      answer: async () => {},
    },
  };
  const tap = (data: string) =>
    handleControlCallback({ id: "c", fromId: 17, fromName: "Vlad", chatId: 17, chatType: "private", messageId: 5, data }, deps);
  return { drafts, said, tap };
}

// Lasă să se termine tot ce nu așteaptă un termen.
const turns = async () => { for (let i = 0; i < 300; i++) await nextTurn(); };
// Primul sondaj, rămas fără răspuns peste cele 10 s cât e așteptat.
async function stillOnItsWay(t: TestContext) {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const release = held();
  const first = sendPoll();
  await turns();
  t.mock.timers.tick(10_000);
  await first;
  return release;
}
// Pornește `work` și trece cele 10 s cât așteaptă primul sondaj.
async function pastTheWait(t: TestContext, work: () => Promise<unknown>) {
  const working = work();
  await turns();
  t.mock.timers.tick(10_000);
  await working;
}

test("„trimite acum” din admin cât alt sondaj e pe drum: un singur sondaj, iar comanda spune că e în grup", async () => {
  const release = held();
  const first = sendPoll();
  await pause(10);
  queue = [command("send_poll")];
  const draining = processCommands();
  await pause(10);
  release();
  await Promise.all([first, draining]);
  assert.equal(polls, 1);
  assert.equal(finished[0].p_result, "sondajul e deja în grup; n-am trimis altul");
});

test("„trimite acum” din admin, iar primul tot fără răspuns după 10 s: comanda spune că pleacă deja", async (t) => {
  const release = await stillOnItsWay(t);
  queue = [command("send_poll")];
  await pastTheWait(t, processCommands);
  release();
  await turns();
  assert.equal(polls, 1);
  assert.equal(finished[0].p_ok, false);
  assert.match(finished[0].p_result, /deja pe drum/);
});

test("/sondaj confirmat cât alt sondaj e pe drum: organizatorul aude că pleacă deja", async (t) => {
  const organizer = await confirmSondaj();
  await organizer.tap(`c:sond:${tomorrowInTz()}`);
  assert.match(organizer.said.at(-1)!, /Trimiți sondajul/);
  const release = await stillOnItsWay(t);
  await pastTheWait(t, () => organizer.tap(`c:ok:${lastToken(organizer.drafts)}`));
  release();
  await turns();
  assert.equal(polls, 1);
  assert.match(organizer.said.at(-1)!, /deja pe drum/);
});

test("două „trimite acum” peste un sondaj rămas fără răspuns: niciunul nu pune al doilea", async () => {
  held(); // nu mai răspunde: trimiterea se închide la 60 s
  const first = sendPoll();
  await pause(10);
  const [second, third] = await Promise.all([sendPoll({ force: true }), sendPoll({ force: true })]);
  assert.equal((await first).ok, false);
  assert.equal(second.ok, false);
  assert.equal(third.ok, false);
  assert.equal(polls, 1);
});

test("comandă cerută înainte ca sondajul să ajungă în grup: nu mai pleacă unul", async () => {
  queue = [command("send_poll")];
  await pause(10);
  await sendPoll();
  await processCommands();
  assert.equal(polls, 1);
  assert.equal(finished[0].p_ok, true);
  assert.equal(finished[0].p_result, "sondajul e deja în grup; n-am trimis altul");
});

test("/sondaj confirmat, iar sondajul programat ajunge în grup între verificare și trimitere", async () => {
  const organizer = await confirmSondaj();
  await organizer.tap(`c:sond:${tomorrowInTz()}`);
  onSilentRead = async () => {
    await pause(10);
    await sendPoll();
  };
  await organizer.tap(`c:ok:${lastToken(organizer.drafts)}`);
  assert.equal(polls, 1);
});

test("o repetare cerută după ce sondajul e în grup pleacă, ca până acum", async () => {
  await sendPoll();
  await pause(10);
  queue = [command("send_poll")];
  await processCommands();
  assert.equal(polls, 2);
  assert.equal(finished[0].p_result, "poll sent");
  assert.equal(row!.poll_message_id, message);
});

test("răspunsul lui Telegram vine după 12 s, ziua anulată între timp: id-ul se salvează, sondajul devine ANULAT", async () => {
  const release = held();
  const sending = sendPoll();
  await pause(10);
  row!.status = "cancelled";
  await pause(110); // „12 s”
  release();
  await sending;
  await pause(10);
  assert.equal(row!.poll_message_id, message);
  await ticks();
  assert.equal(edits.length, 1);
  assert.match(edits[0].text, /ANULAT/);
});

test("comanda din coadă nu ține ticul peste 10 s, iar răspunsul de după salvează id-ul", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const release = held();
  queue = [command("send_poll")];
  let done = false;
  const draining = processCommands().then(() => { done = true; });
  await turns();
  t.mock.timers.tick(10_000);
  await turns();
  assert.equal(done, true, "ticul încă așteaptă comanda");
  assert.equal(finished[0].p_ok, false);
  assert.match(finished[0].p_result, /neconfirmată/);
  release();
  await draining;
  await turns();
  assert.equal(row!.poll_message_id, message);
});

test("Telegram nu răspunde deloc: nimic salvat, cel programat nu reîncearcă, o cerere nouă pleacă", async () => {
  held();
  assert.equal((await sendPoll()).ok, false);
  assert.equal(row!.poll_message_id, null);
  holdSend = null;
  assert.equal((await sendPoll()).ok, false);
  assert.equal(polls, 1);
  await pause(10);
  assert.equal((await sendPoll({ force: true })).ok, true);
  assert.equal(polls, 2);
});

test("id-ul nesalvat se scrie singur la un tic, iar ziua schimbată ajunge în sondaj", async () => {
  saveDown = true;
  assert.equal((await sendPoll()).ok, true);
  assert.equal(row!.poll_message_id, null);
  row!.status = "cancelled";
  saveDown = false;
  await ticks();
  assert.equal(row!.poll_message_id, message);
  assert.match(edits.at(-1)!.text, /ANULAT/);
  assert.deepEqual(alerts, []);
});

test("sondaj în grup cu id nesalvat: „trimite acum” nu pune al doilea", async () => {
  saveDown = true;
  await sendPoll();
  await pause(10);
  queue = [command("send_poll")];
  await processCommands();
  assert.equal(polls, 1);
  assert.equal(finished[0].p_result, "sondajul e deja în grup; n-am trimis altul");
  saveDown = false;
  await redrawStalePolls(); // nu lasă nimic de salvat testului următor
});

test("id-ul care tot nu se salvează: organizatorii aud o dată", async () => {
  saveDown = true;
  await sendPoll();
  for (let i = 0; i < 8; i++) await redrawStalePolls();
  await pause(10);
  assert.equal(alerts.filter((text) => /nu-l pot salva/.test(text)).length, 1);
  saveDown = false;
  await redrawStalePolls();
  assert.equal(row!.poll_message_id, message);
});

test("„trimite acum” cerut pentru o zi trecută: nu pleacă, nu apare antrenament, comanda spune de ce", async () => {
  row = null;
  queue = [command("send_poll", 2)];
  await processCommands();
  assert.equal(polls, 0);
  assert.equal(row, null);
  assert.equal(finished[0].p_ok, false);
  const day = shiftLocalDate(todayInTz(), -1);
  assert.equal(finished[0].p_result, `sondajul cerut era pentru ${fmtDate(day)}, zi care a trecut; n-a plecat`);
});

test("„trimite acum” cerut ieri: sondajul e pentru azi, ziua care era „mâine” atunci", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2027-03-10T05:00:00+02:00") });
  row = null;
  queue = [command("send_poll", 1)];
  await processCommands();
  assert.equal(polls, 1);
  assert.equal(row!.session_date, "2027-03-10");
});

test("„trimite acum” cerut ieri, citit după ora antrenamentului: nu pleacă", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2027-03-11T07:00:00+02:00") });
  row = null;
  queue = [command("send_poll", 1)];
  await processCommands();
  assert.equal(polls, 0);
  assert.equal(row, null);
  assert.match(finished[0].p_result, /antrenamentul de azi a început; sondajul n-a plecat/);
});

// Cardul ține un singur draft viu pe chat; testul îl ia de acolo.
function lastToken(drafts: DraftStore): string {
  const all = (drafts as unknown as { byToken: Map<string, unknown> }).byToken;
  return [...all.keys()].at(-1)!;
}
