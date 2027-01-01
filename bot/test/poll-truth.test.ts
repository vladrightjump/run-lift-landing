import assert from "node:assert/strict";
import { beforeEach, mock, test, type TestContext } from "node:test";
import { setImmediate as nextTurn } from "node:timers/promises";
import { processCommands } from "../src/jobs/process-commands.js";
import { sendPoll } from "../src/jobs/send-poll.js";
import { redrawStalePolls } from "../src/jobs/stale-polls.js";
import { realPorts } from "../src/jobs/day-ops.js";
import { handleControlCallback, type ControlDeps } from "../src/control.js";
import { DraftStore } from "../src/lib/drafts.js";
import { tomorrowInTz } from "../src/lib/tz.js";

// Ce citește organizatorul despre sondaj e ce s-a întâmplat: închiderea comenzii
// care a căzut, copia veche rămasă ANULAT, al doilea „Confirmă” și anularea din
// admin cât sondajul e pe drum.
Object.assign(process.env, {
  SUPABASE_URL: "http://supabase.invalid", SUPABASE_SERVICE_ROLE_KEY: "test-fara-cheie",
  TELEGRAM_BOT_TOKEN: "fake-token", TELEGRAM_ADMIN_CHAT_IDS: "17", TELEGRAM_GROUP_CHAT_ID: "-100",
});
for (const method of ["log", "warn", "error"] as const) mock.method(console, method, () => {});

type Row = {
  id: string; session_date: string; starts_at: string; location: string;
  status: string; poll_message_id: number | null; poll_stale: boolean; poll_wording: unknown;
};
// Un rând din coada `bot_actions`, cu preluarea lui.
type Action = {
  id: string; action: string; status: string; result: string | null; claimedAt: number | null;
  created_at: string; payload: Record<string, unknown> | null;
};
let row: Row;
let rows = 0;
let commands = 0;
let message = 500;
let polls = 0;
let actions: Action[] = [];
let saveDown = false;
let closeFails = 0;
const notices: string[] = [];
const alerts: string[] = [];
// Ce arată fiecare mesaj din grup.
const shown = new Map<number, string>();
// Telegram primește cererea și răspunde abia când e lăsat.
let holdSend: Promise<void> | null = null;
let holdEdit: { message: number; until: Promise<void> } | null = null;
let sendReply: number | null = null; // codul cu care răspunde la trimitere, în loc de ok

const FIVE_MINUTES = 5 * 60_000;

// `bot_claim_actions`, ca în SQL: întâi închide preluările vechi, apoi preia.
function claim(limit: number) {
  const expired = actions.filter((a) => a.status === "pending" && a.claimedAt !== null && Date.now() - a.claimedAt > FIVE_MINUTES);
  for (const a of expired) Object.assign(a, { status: "failed", result: "neconfirmat" });
  const fresh = actions.filter((a) => a.status === "pending" && a.claimedAt === null).slice(0, limit);
  for (const a of fresh) a.claimedAt = Date.now();
  return [...expired, ...fresh].map((a) => ({ ...a }));
}

globalThis.fetch = async (input, init) => {
  const url = decodeURIComponent(String(input instanceof Request ? input.url : input));
  const body = init?.body ? JSON.parse(String(init.body)) : null;
  if (url.includes("api.telegram.org")) {
    if (url.endsWith("/editMessageText")) {
      if (holdEdit?.message === body.message_id) {
        const { until } = holdEdit!;
        holdEdit = null;
        await until;
      }
      shown.set(body.message_id, body.text);
    }
    if (url.endsWith("/sendMessage")) {
      if (String(body.chat_id) !== "-100") alerts.push(body.text);
      else if (!body.reply_markup) notices.push(body.text);
      else {
        polls += 1;
        const id = ++message;
        const code = sendReply;
        await holdSend;
        if (code) return Response.json({ ok: false, error_code: code }, { status: code });
        shown.set(id, body.text);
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
      if (saveDown && "poll_message_id" in body) return Response.json({ message: "down" }, { status: 503 });
      Object.assign(row, body);
      return Response.json([]);
    }
    if (url.includes("poll_message_id=not.is.null") && !row.poll_message_id) return Response.json([]);
    return Response.json([{ ...row }]);
  }
  if (path === "bot_claim_actions") return Response.json(claim(body.p_limit));
  if (path === "bot_finish_action") {
    if (closeFails > 0) {
      closeFails -= 1;
      return Response.json({ message: "down" }, { status: 503 });
    }
    const a = actions.find((x) => x.id === body.p_action && x.status === "pending" && x.claimedAt !== null);
    if (a) Object.assign(a, { status: body.p_ok ? "done" : "failed", result: body.p_result });
    return Response.json(null);
  }
  if (path === "bot_actions" && init?.method === "PATCH") {
    const a = actions.find((x) => url.includes(`id=eq.${x.id}`));
    if (a) Object.assign(a, { status: body.status, result: body.result });
    return Response.json([]);
  }
  return Response.json([]);
};

beforeEach(() => {
  row = {
    id: `s-${++rows}`, session_date: tomorrowInTz(), starts_at: "06:30:00", location: "Parc",
    status: "scheduled", poll_message_id: null, poll_stale: false, poll_wording: null,
  };
  polls = 0;
  actions = [];
  saveDown = false;
  closeFails = 0;
  holdSend = null;
  holdEdit = null;
  sendReply = null;
  notices.length = 0;
  alerts.length = 0;
  shown.clear();
});

const queue = (action = "send_poll", over: Partial<Action> = {}) => {
  const a: Action = {
    id: `a-${++commands}`, action, status: "pending", result: null, claimedAt: null,
    created_at: new Date().toISOString(), payload: action === "send_poll" ? null : { data: row.session_date },
    ...over,
  };
  actions.push(a);
  return a;
};
const tick = () => processCommands().catch(() => {});
// Preluările trec de 5 minute.
const age = () => { for (const a of actions) if (a.claimedAt !== null) a.claimedAt -= FIVE_MINUTES + 1000; };
// Adminul oferă „Reîncearcă” la o comandă eșuată și pune în coadă una nouă, fără avertisment.
async function retryFromAdmin() {
  if (!actions.some((a) => a.status === "failed")) return;
  await pause(5);
  queue();
  await tick();
}
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const turns = async () => { for (let i = 0; i < 300; i++) await nextTurn(); };
const ticks = async () => { for (let i = 0; i < 3; i++) await redrawStalePolls(); };
function held() {
  let release!: () => void;
  const until = new Promise<void>((resolve) => { release = resolve; });
  return { until, release };
}
const cancelNotices = () => notices.filter((text) => /Anulat/.test(text)).length;

// ── 1. Închiderea comenzii care a căzut o dată ──────────────────────────────

test("închiderea cade o dată: ticul următor închide comanda, fără al doilea sondaj", async () => {
  closeFails = 1;
  const command = queue();
  await tick();
  assert.equal(command.status, "pending");
  await tick();
  assert.deepEqual([command.status, command.result], ["done", "poll sent"]);
  age();
  await tick();
  await retryFromAdmin();
  assert.equal(polls, 1);
});

test("închiderea cade, botul repornește, id-ul e salvat: comanda nu rămâne de reîncercat", async () => {
  // Ce a lăsat în urmă procesul dinainte: sondajul salvat și comanda preluată.
  row.poll_message_id = 40;
  const command = queue("send_poll", { claimedAt: Date.now() - FIVE_MINUTES - 1000 });
  await tick();
  assert.equal(command.status, "done");
  assert.match(command.result!, /sondajul e în grup/);
  await retryFromAdmin();
  assert.equal(polls, 0);
  assert.deepEqual(alerts, []);
  // Repetarea aleasă după avertismentul „e deja în grup” pleacă.
  queue();
  await tick();
  assert.equal(polls, 1);
});

test("comanda rămasă neconfirmată fără sondaj salvat: „Reîncearcă” rămâne, organizatorii aud", async () => {
  const command = queue("send_poll", { claimedAt: Date.now() - FIVE_MINUTES - 1000 });
  await tick();
  assert.equal(command.status, "failed");
  await turns();
  assert.equal(alerts.filter((text) => /send_poll/.test(text)).length, 1);
});

// ── 2. Sondajul vechi, după repetare, anulare și un răspuns încet ───────────

test("repetare, anulare și editare încet de răspuns: sondajul vechi revine deschis", async () => {
  await sendPoll();
  const older = message;
  await pause(5);
  const send = held();
  holdSend = send.until;
  const repeating = sendPoll({ force: true });
  await pause(20);
  row.status = "cancelled";
  const edit = held();
  holdEdit = { message: older, until: edit.until };
  const redrawing = realPorts().redrawPoll(row.session_date);
  await pause(20);
  send.release();
  await repeating;
  edit.release();
  await redrawing;
  assert.match(shown.get(older)!, /ANULAT/);
  await ticks();
  row.status = "scheduled";
  await ticks();
  assert.doesNotMatch(shown.get(older)!, /ANULAT/);
  assert.doesNotMatch(shown.get(message)!, /ANULAT/);
});

// ── 3. Al doilea „Confirmă” ─────────────────────────────────────────────────

async function confirmSondaj() {
  const drafts = new DraftStore();
  const heard: string[] = [];
  const deps: ControlDeps = {
    ports: realPorts(), organizers: [17], drafts,
    tg: {
      send: async (_chat, text) => { heard.push(text); return 1; },
      edit: async (_chat, _id, text) => { heard.push(text); },
      answer: async (_id, text) => { if (text) heard.push(text); },
    },
  };
  const tap = (data: string) =>
    handleControlCallback({ id: "c", fromId: 17, fromName: "Vlad", chatId: 17, chatType: "private", messageId: 5, data }, deps);
  await tap(`c:sond:${row.session_date}`);
  const token = [...(drafts as unknown as { byToken: Map<string, unknown> }).byToken.keys()].at(-1)!;
  return { heard, confirm: () => tap(`c:ok:${token}`) };
}

test("al doilea „Confirmă” cât sondajul e pe drum: „E pe drum.”, iar după răspuns „E deja făcut.”", async () => {
  const organizer = await confirmSondaj();
  const send = held();
  holdSend = send.until;
  const first = organizer.confirm();
  await pause(30);
  await organizer.confirm();
  assert.equal(organizer.heard.at(-1), "E pe drum.");
  send.release();
  await first;
  await organizer.confirm();
  assert.equal(organizer.heard.at(-1), "E deja făcut.");
  assert.equal(polls, 1);
});

test("două „Confirmă” deodată: al doilea aude „E pe drum.”", async () => {
  const organizer = await confirmSondaj();
  const send = held();
  holdSend = send.until;
  const both = [organizer.confirm(), organizer.confirm()];
  await pause(30);
  assert.equal(organizer.heard.at(-1), "E pe drum.");
  send.release();
  await Promise.all(both);
  assert.equal(polls, 1);
});

// ── 4. Anularea din admin cât sondajul n-are id salvat ──────────────────────

test("anulare din admin cât sondajul e pe drum: anunțul pleacă o dată, când sondajul ajunge", async (t: TestContext) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const send = held();
  holdSend = send.until;
  const sending = sendPoll();
  await turns();
  row.status = "cancelled";
  const command = queue("cancel_session");
  let done = false;
  const draining = tick().then(() => { done = true; });
  await turns();
  t.mock.timers.tick(10_000);
  await turns();
  assert.equal(done, true, "ticul încă așteaptă anunțul");
  assert.equal(command.status, "pending");
  assert.equal(cancelNotices(), 0);
  send.release();
  await sending;
  await draining;
  await turns();
  assert.deepEqual([command.status, command.result], ["done", "anunțat"]);
  await redrawStalePolls();
  assert.match(shown.get(message)!, /ANULAT/);
  assert.equal(cancelNotices(), 1);
});

test("anulare din admin cu id-ul încă nesalvat: anunțul pleacă o dată", async () => {
  saveDown = true;
  await sendPoll();
  row.status = "cancelled";
  const command = queue("cancel_session");
  await tick();
  assert.deepEqual([command.status, command.result], ["done", "anunțat"]);
  saveDown = false;
  await ticks();
  assert.match(shown.get(message)!, /ANULAT/);
  assert.equal(cancelNotices(), 1);
});

for (const [name, code, notices_] of [
  ["rămas neconfirmat (5xx): poate fi în grup, anunțul pleacă", 502, 1],
  ["refuzat de Telegram: nimic de anunțat", 400, 0],
] as const) {
  test(`anulare peste un sondaj pe drum, ${name}`, async () => {
    const send = held();
    holdSend = send.until;
    sendReply = code;
    const sending = sendPoll();
    await pause(20);
    row.status = "cancelled";
    queue("cancel_session");
    const draining = tick();
    await pause(20);
    send.release();
    await Promise.all([sending, draining]);
    assert.equal(cancelNotices(), notices_);
  });
}

test("anulare cu un sondaj deja salvat, cât o repetare e pe drum: anunțul nu așteaptă, cel vechi devine ANULAT", async () => {
  await sendPoll();
  const older = message;
  await pause(5);
  const send = held();
  holdSend = send.until;
  const repeating = sendPoll({ force: true });
  await pause(20);
  row.status = "cancelled";
  queue("cancel_session");
  const draining = tick();
  await pause(30);
  const early = cancelNotices();
  send.release();
  await Promise.all([repeating, draining]);
  assert.equal(early, 1);
  assert.match(shown.get(older)!, /ANULAT/);
  await ticks();
  assert.match(shown.get(message)!, /ANULAT/);
  assert.equal(cancelNotices(), 1);
});
