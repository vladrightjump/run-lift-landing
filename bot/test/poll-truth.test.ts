import assert from "node:assert/strict";
import { beforeEach, mock, test } from "node:test";
import { setImmediate as nextTurn } from "node:timers/promises";
import { processCommands } from "../src/jobs/process-commands.js";
import { forgetUnlisted, saveUnsavedPolls, sendPoll } from "../src/jobs/send-poll.js";
import { redrawStalePolls } from "../src/jobs/stale-polls.js";
import { realPorts } from "../src/jobs/day-ops.js";
import { handleControlCallback, handleOrganizerText, type ControlDeps } from "../src/control.js";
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
let loseSaveAnswer = false; // scrierea reușește, răspunsul ei nu ajunge
let sessionReadFails = 0;
let beforeStatusWrite: null | (() => Promise<void>) = null;
const notices: string[] = [];
const alerts: string[] = [];
const journal: { action: string; status: string; result: string }[] = [];
let noticeDown = false;
let editDown = false; // redesenarea sondajului cade
let readDownAfterWrite = false;
let readDown = false;
// Ce arată fiecare mesaj din grup.
const shown = new Map<number, string>();
// Telegram primește cererea și răspunde abia când e lăsat.
let holdSend: Promise<void> | null = null;
let holdEdit: { message: number; until: Promise<void> } | null = null;
let sendReply: number | null = null; // codul cu care răspunde la trimitere, în loc de ok
let noRow = false; // ziua n-are încă rând în bază

const FIVE_MINUTES = 5 * 60_000;

// `bot_claim_actions`, ca în SQL: întâi închide preluările vechi, apoi preia.
function claim(limit: number) {
  const expired = actions.filter((a) => a.status === "pending" && a.claimedAt !== null && Date.now() - a.claimedAt > FIVE_MINUTES);
  for (const a of expired) Object.assign(a, { status: "failed", result: "neconfirmat" });
  const fresh = actions.filter((a) => a.status === "pending" && a.claimedAt === null).slice(0, limit);
  for (const a of fresh) a.claimedAt = Date.now();
  return [...expired, ...fresh].map((a) => ({ ...a }));
}

// Ce întoarce PostgREST după un `update`: filtrele simple nu se mai aplică pe
// rândul scris, dar un `or=` se aplică din nou (`addLogicTrees` în Plan.hs).
function stillMatches(url: string, written: Row): boolean {
  const or = new URL(url).searchParams.get("or");
  if (!or) return true;
  return or.slice(1, -1).split(",").some((term) => {
    const [column, op, value] = term.split(".");
    const now = written[column as keyof Row] as number | null;
    return op === "is" ? now === null : now !== null && now < Number(value);
  });
}

globalThis.fetch = async (input, init) => {
  const url = decodeURIComponent(String(input instanceof Request ? input.url : input));
  const body = init?.body ? JSON.parse(String(init.body)) : null;
  if (url.includes("api.telegram.org")) {
    if (url.endsWith("/editMessageText")) {
      if (editDown) return Response.json({ ok: false, error_code: 429, description: "Too Many Requests" }, { status: 429 });
      if (holdEdit?.message === body.message_id) {
        const { until } = holdEdit!;
        holdEdit = null;
        await until;
      }
      shown.set(body.message_id, body.text);
    }
    if (url.endsWith("/sendMessage")) {
      if (String(body.chat_id) !== "-100") alerts.push(body.text);
      else if (!body.reply_markup) {
        if (noticeDown) return Response.json({ ok: false, error_code: 403, description: "bot was kicked" }, { status: 403 });
        notices.push(body.text);
      }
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
    const config = { updated_at: "2026-12-01T00:00:00Z", training_time: "06:30", location: "Parc", poll_days: [0, 1, 2, 3, 4, 5, 6] };
    return Response.json(new Headers(init?.headers).get("accept")?.includes("object") ? config : [config]);
  }
  if (path === "training_sessions") {
    if (init?.method === "POST") {
      noRow = false;
      return Response.json({ id: row.id }, { status: 201 });
    }
    if (noRow && (init?.method ?? "GET") === "GET") return Response.json([]);
    if (init?.method === "PATCH") {
      if ("poll_message_id" in body) {
        if (saveDown) return Response.json({ message: "down" }, { status: 503 });
        if (!url.includes(`id=eq.${row.id}`)) return Response.json([]); // id-ul altui antrenament
      }
      if (("status" in body || "starts_at" in body) && beforeStatusWrite) {
        const before = beforeStatusWrite;
        beforeStatusWrite = null;
        await before();
      }
      const filter = new URL(url).searchParams.get("or");
      if (filter && row.poll_message_id && row.poll_message_id >= body.poll_message_id) return Response.json([]);
      Object.assign(row, body);
      if (readDownAfterWrite && ("status" in body || "starts_at" in body)) readDown = true;
      if (loseSaveAnswer && "poll_message_id" in body) {
        loseSaveAnswer = false;
        return Response.json({ message: "lost" }, { status: 500 });
      }
      // `update … returning`: ziua așa cum era când s-a scris.
      return Response.json(url.includes("select=status") && stillMatches(url, row) ? [{ status: row.status }] : []);
    }
    if (readDown) return Response.json({ message: "down" }, { status: 400 });
    if (sessionReadFails > 0 && url.includes("select=status,poll_message_id&")) {
      sessionReadFails -= 1;
      return Response.json({ message: "down" }, { status: 400 });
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
  if (path === "bot_actions" && (init?.method ?? "GET") === "GET") {
    const query = new URL(url).searchParams;
    return Response.json(actions.filter((a) =>
      query.get("status") === `eq.${a.status}` && query.get("action")?.includes(a.action)
      && query.get("payload->>data") === `eq.${a.payload?.data}`));
  }
  if (path === "bot_actions" && init?.method === "POST") {
    journal.push(body);
    return Response.json(null, { status: 201 });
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
  loseSaveAnswer = false;
  sessionReadFails = 0;
  beforeStatusWrite = null;
  holdSend = null;
  holdEdit = null;
  sendReply = null;
  noRow = false;
  notices.length = 0;
  alerts.length = 0;
  journal.length = 0;
  noticeDown = false;
  editDown = false;
  readDownAfterWrite = false;
  readDown = false;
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

// ── 4. Anularea și reactivarea cât sondajul n-are id salvat ─────────────────

// `admin_sala_seteaza_antrenament`: comanda intră în coadă numai dacă ziua are un
// id de sondaj salvat (`if v_schimbat and v_sondaj is not null`).
function admin(status: "cancelled" | "scheduled") {
  row.status = status;
  if (row.poll_message_id) queue(status === "cancelled" ? "cancel_session" : "reactivate_session");
}
// Un tic al botului: coada, apoi sondajele din grup.
const botTick = async () => {
  await tick();
  await redrawStalePolls();
  await pause(5);
};
const said = (pattern: RegExp) => notices.filter((text) => pattern.test(text));
const cancels = () => said(/Anulat:/);
const returns = () => said(/Reactivat:/);
// Sondajul plecat, cu Telegram care n-a răspuns încă.
async function onItsWay() {
  const send = held();
  holdSend = send.until;
  const sending = sendPoll();
  await pause(20);
  return { arrive: async () => { send.release(); await sending; holdSend = null; } };
}
// Sondajul în grup, cu id-ul pe care baza nu-l primește.
async function unsavedInGroup() {
  saveDown = true;
  await sendPoll();
}

test("anulare din admin cât sondajul e pe drum: anunțul pleacă o dată, când sondajul ajunge", async () => {
  const poll = await onItsWay();
  admin("cancelled");
  await botTick();
  assert.equal(cancels().length, 0, "nu se știe încă dacă sondajul ajunge");
  await poll.arrive();
  await botTick();
  await botTick();
  assert.equal(cancels().length, 1);
  assert.match(shown.get(message)!, /ANULAT/);
  assert.deepEqual(journal.map((j) => [j.action, j.status, j.result]), [["cancel_session", "done", "anunțat"]]);
});

test("id nesalvat: anularea din admin se anunță o dată, iar reactivarea o retrage o dată", async () => {
  await unsavedInGroup();
  admin("cancelled");
  await botTick();
  await botTick();
  assert.equal(cancels().length, 1);
  admin("scheduled");
  await botTick();
  await botTick();
  assert.equal(returns().length, 1);
  assert.match(returns()[0], /06:30[\s\S]*Sondajul de mai sus e din nou deschis/);
  saveDown = false;
  await botTick();
  await botTick();
  assert.deepEqual([cancels().length, returns().length], [1, 1]);
});

test("anunțată cu id nesalvat, reactivată chiar când id-ul se scrie: tot se retrage o dată", async () => {
  await unsavedInGroup();
  admin("cancelled");
  await botTick();
  admin("scheduled");
  saveDown = false;
  await botTick();
  await botTick();
  assert.deepEqual([cancels().length, returns().length], [1, 1]);
});

test("sondaj neconfirmat: anularea se anunță, iar retragerea spune ziua, ora și locul, fără „sondajul de mai sus”", async () => {
  const send = held();
  holdSend = send.until;
  sendReply = 502;
  const sending = sendPoll();
  await pause(20);
  admin("cancelled");
  send.release();
  await sending;
  await botTick();
  assert.equal(cancels().length, 1);
  admin("scheduled");
  await botTick();
  await botTick();
  assert.equal(returns().length, 1);
  assert.match(returns()[0], /06:30[\s\S]*Parc[\s\S]*antrenamentul are loc/i);
  assert.doesNotMatch(returns()[0], /Sondajul/);
});

test("anunțul care nu pleacă: o singură încercare, în jurnal ca eșuat, iar organizatorii aud", async () => {
  await unsavedInGroup();
  noticeDown = true;
  admin("cancelled");
  await botTick();
  noticeDown = false;
  await botTick();
  assert.equal(cancels().length, 0);
  assert.deepEqual(journal.map((j) => [j.action, j.status]), [["cancel_session", "failed"]]);
  assert.equal(alerts.filter((text) => /cancel_session/.test(text)).length, 1);
});

test("anulată și reactivată înainte de tic, cu id nesalvat: nimic de spus", async () => {
  await unsavedInGroup();
  admin("cancelled");
  admin("scheduled");
  await botTick();
  assert.deepEqual(notices, []);
});

test("sondaj refuzat de Telegram, apoi anulare: nimic de anunțat", async () => {
  sendReply = 400;
  await sendPoll();
  admin("cancelled");
  await botTick();
  assert.deepEqual(notices, []);
});

test("anulat pe drum, id salvat, reactivat înainte de tic: nu vine un „Anulat” după „Reactivat”", async () => {
  const poll = await onItsWay();
  admin("cancelled");
  await poll.arrive();
  admin("scheduled"); // baza are id-ul: comanda intră în coadă
  await botTick();
  await botTick();
  assert.equal(cancels().length, 0);
  assert.equal(returns().length, 1);
});

// ── 4b. Aceleași două din Telegram ──────────────────────────────────────────

async function organizerChat() {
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
  const ask = (text: string) => handleOrganizerText({ chatId: 17, chatType: "private", fromId: 17, fromName: "Vlad", text }, deps);
  const confirm = () => {
    const token = [...(drafts as unknown as { byToken: Map<string, unknown> }).byToken.keys()].at(-1)!;
    return handleControlCallback({ id: "c", fromId: 17, fromName: "Vlad", chatId: 17, chatType: "private", messageId: 5, data: `c:ok:${token}` }, deps);
  };
  return { heard, ask, confirm };
}

test("/anuleaza cât sondajul e pe drum: anunțul pleacă o dată, cu motivul, când sondajul ajunge", async () => {
  const poll = await onItsWay();
  const vlad = await organizerChat();
  await vlad.ask("/anuleaza mâine ploaie");
  assert.match(vlad.heard.at(-1)!, /anunțul pleacă dacă sondajul a ajuns/);
  const confirming = vlad.confirm();
  await pause(20);
  await botTick(); // ticul nu i-o ia înainte
  assert.equal(cancels().length, 0);
  await poll.arrive();
  await confirming;
  await botTick();
  assert.equal(cancels().length, 1);
  assert.match(cancels()[0], /Motiv: ploaie/);
  assert.match(vlad.heard.at(-1)!, /Grupul a fost anunțat/);
});

test("/anuleaza, apoi /reactiveaza, cu id nesalvat: câte un anunț, și niciunul în plus la tic", async () => {
  await unsavedInGroup();
  const vlad = await organizerChat();
  await vlad.ask("/anuleaza mâine");
  await vlad.confirm();
  await botTick();
  await vlad.ask("/reactiveaza mâine");
  assert.match(vlad.heard.at(-1)!, /anunțul pleacă dacă sondajul a ajuns/);
  await vlad.confirm();
  await botTick();
  assert.deepEqual([cancels().length, returns().length], [1, 1]);
  assert.match(vlad.heard.at(-1)!, /Grupul a fost anunțat/);
});

test("/anuleaza peste un sondaj pe drum pe care Telegram îl refuză: nimic în grup, și nu spune că a anunțat", async () => {
  sendReply = 400;
  const poll = await onItsWay();
  const vlad = await organizerChat();
  await vlad.ask("/anuleaza mâine");
  const confirming = vlad.confirm();
  await pause(20);
  await poll.arrive();
  await confirming;
  assert.deepEqual(notices, []);
  assert.doesNotMatch(vlad.heard.at(-1)!, /anunțat/);
});

test("/anuleaza, iar citirea de după scriere cade: organizatorul primește răspuns, iar ticul anunță", async () => {
  await unsavedInGroup();
  const vlad = await organizerChat();
  await vlad.ask("/anuleaza mâine");
  readDownAfterWrite = true;
  await vlad.confirm();
  assert.match(vlad.heard.at(-1)!, /Gata/);
  assert.doesNotMatch(vlad.heard.at(-1)!, /anunțat/);
  readDownAfterWrite = readDown = false;
  await botTick();
  await botTick();
  assert.equal(cancels().length, 1);
});

test("anulare cu un sondaj deja salvat, cât o repetare e pe drum: anunțul nu așteaptă, cel vechi devine ANULAT", async () => {
  await sendPoll();
  const older = message;
  await pause(5);
  const send = held();
  holdSend = send.until;
  const repeating = sendPoll({ force: true });
  await pause(20);
  admin("cancelled");
  const draining = tick();
  await pause(30);
  const early = cancels().length;
  send.release();
  await Promise.all([repeating, draining]);
  assert.equal(early, 1);
  assert.match(shown.get(older)!, /ANULAT/);
  await ticks();
  assert.match(shown.get(message)!, /ANULAT/);
  assert.equal(cancels().length, 1);
});

// ── Salvarea id-ului al cărei răspuns nu spune nimic ────────────────────────

test("prima salvare cade, adminul anulează, reîncercarea scrie: grupul aude o dată", async () => {
  await unsavedInGroup();
  admin("cancelled");
  saveDown = false;
  await botTick();
  await botTick();
  assert.equal(row.poll_message_id, message);
  assert.equal(cancels().length, 1);
});

test("anulare anunțată, reactivare, iar reîncercarea salvării reușește: „Reactivat” vine o dată", async () => {
  await unsavedInGroup();
  admin("cancelled");
  await botTick();
  admin("scheduled");
  saveDown = false;
  await botTick();
  await botTick();
  assert.deepEqual([cancels().length, returns().length], [1, 1]);
});

async function lostAnswer(cancelled: boolean) {
  const poll = await onItsWay();
  if (cancelled) admin("cancelled");
  loseSaveAnswer = true;
  await poll.arrive();
}

test("răspunsul salvării se pierde, anulat cât era pe drum: grupul aude o dată", async () => {
  await lostAnswer(true);
  await botTick();
  await botTick();
  assert.equal(cancels().length, 1);
});

test("răspunsul salvării se pierde și prima recitire cade: anunțul vine la ticul următor", async () => {
  await lostAnswer(true);
  sessionReadFails = 1;
  await botTick();
  await botTick();
  await botTick();
  assert.equal(cancels().length, 1);
});

test("răspunsul salvării se pierde, apoi anulare: comanda din coadă anunță, botul nu mai spune o dată", async () => {
  await lostAnswer(false);
  admin("cancelled"); // baza are id-ul: comanda intră în coadă
  await redrawStalePolls(); // reîncercarea o găsește încă nepreluată
  await botTick();
  await botTick();
  assert.equal(cancels().length, 1);
});

test("anunțată cu id nesalvat, reactivată, id salvat, anulată iar: fără al doilea „Anulat”", async () => {
  await unsavedInGroup();
  admin("cancelled");
  await botTick();
  admin("scheduled");
  saveDown = false;
  await saveUnsavedPolls();
  admin("cancelled");
  await botTick();
  await botTick();
  assert.deepEqual([cancels().length, returns().length], [1, 0]);
  assert.match(shown.get(message)!, /ANULAT/);
});

test("la fel din Telegram: /anuleaza nu mai trimite al doilea „Anulat”", async () => {
  await unsavedInGroup();
  admin("cancelled");
  await botTick();
  admin("scheduled");
  saveDown = false;
  await saveUnsavedPolls();
  const vlad = await organizerChat();
  await vlad.ask("/anuleaza mâine");
  await vlad.confirm();
  await botTick();
  assert.deepEqual([cancels().length, returns().length], [1, 0]);
});

// ── /anuleaza cât id-ul se salvează ─────────────────────────────────────────

async function cancelWhileSaving(then: () => void = () => {}) {
  const poll = await onItsWay();
  const vlad = await organizerChat();
  await vlad.ask("/anuleaza mâine ploaie");
  beforeStatusWrite = async () => { await poll.arrive(); then(); };
  await vlad.confirm();
  return vlad;
}

test("/anuleaza, iar id-ul se salvează între citire și scriere: grupul aude o dată", async () => {
  const vlad = await cancelWhileSaving();
  await botTick();
  await botTick();
  assert.equal(cancels().length, 1);
  assert.match(cancels()[0], /Motiv: ploaie/);
  assert.match(shown.get(message)!, /ANULAT/);
  assert.match(vlad.heard.at(-1)!, /Grupul a fost anunțat/);
});

test("la fel, dar citirea de după scriere cade: organizatorul citește că anunțul n-a plecat", async () => {
  const vlad = await cancelWhileSaving(() => { readDownAfterWrite = true; });
  assert.deepEqual(notices, []);
  assert.match(vlad.heard.at(-1)!, /anunțul \(cod /);
});

// ── /muta cât sondajul n-are id salvat ──────────────────────────────────────

const moves = () => said(/Mutat:/);
const NEVER_SENT = /n-a plecat încă/;
// „/muta mâine 07:45”, până la previzualizare.
async function askMove() {
  const vlad = await organizerChat();
  await vlad.ask("/muta mâine 07:45");
  return vlad;
}

test("/muta cu id nesalvat: previzualizarea spune adevărul, iar grupul aude mutarea o dată", async () => {
  await unsavedInGroup();
  const vlad = await askMove();
  assert.doesNotMatch(vlad.heard.at(-1)!, NEVER_SENT);
  assert.match(vlad.heard.at(-1)!, /anunțul pleacă dacă sondajul a ajuns/);
  await vlad.confirm();
  assert.equal(moves().length, 1);
  assert.match(moves()[0], /06:30 → 07:45[\s\S]*/);
  assert.match(vlad.heard.at(-1)!, /Grupul a fost anunțat/);
  saveDown = false;
  await botTick();
  await botTick();
  assert.equal(moves().length, 1);
  assert.match(shown.get(message)!, /07:45/);
});

test("/muta cât sondajul e pe drum: anunțul pleacă după ce ajunge", async () => {
  const poll = await onItsWay();
  const vlad = await askMove();
  assert.doesNotMatch(vlad.heard.at(-1)!, NEVER_SENT);
  const confirming = vlad.confirm();
  await pause(20);
  assert.equal(moves().length, 0, "nu se știe încă dacă sondajul ajunge");
  await poll.arrive();
  await confirming;
  assert.equal(moves().length, 1);
  assert.match(vlad.heard.at(-1)!, /Grupul a fost anunțat/);
});

test("/muta, iar id-ul se salvează între citire și scriere: grupul aude o dată", async () => {
  const poll = await onItsWay();
  const vlad = await askMove();
  beforeStatusWrite = () => poll.arrive();
  await vlad.confirm();
  await botTick();
  assert.equal(moves().length, 1);
  assert.match(shown.get(message)!, /07:45/);
  assert.match(vlad.heard.at(-1)!, /Grupul a fost anunțat/);
});

test("/muta cu anunțul care nu pleacă: organizatorul citește că n-a plecat", async () => {
  await unsavedInGroup();
  const vlad = await askMove();
  noticeDown = true;
  await vlad.confirm();
  assert.match(vlad.heard.at(-1)!, /anunțul \(cod /);
  assert.doesNotMatch(vlad.heard.at(-1)!, /anunțat/);
  assert.deepEqual(journal.map((j) => [j.action, j.status]), [["move_session", "failed"]]);
});

test("/muta, iar citirea de după scriere cade: organizatorul citește că anunțul n-a plecat", async () => {
  await unsavedInGroup();
  const vlad = await askMove();
  readDownAfterWrite = true;
  await vlad.confirm();
  assert.deepEqual(notices, []);
  assert.match(vlad.heard.at(-1)!, /anunțul \(cod /);
});

test("/muta peste un sondaj pe drum pe care Telegram îl refuză: nimic în grup, și nu spune că a anunțat", async () => {
  sendReply = 400;
  const poll = await onItsWay();
  const vlad = await askMove();
  assert.doesNotMatch(vlad.heard.at(-1)!, NEVER_SENT);
  const confirming = vlad.confirm();
  await pause(20);
  await poll.arrive();
  await confirming;
  assert.deepEqual(notices, []);
  assert.match(vlad.heard.at(-1)!, /Gata/);
  assert.doesNotMatch(vlad.heard.at(-1)!, /anunțat/);
});

test("/muta cu sondaj neconfirmat: anunțul nu trimite la un mesaj care poate lipsi", async () => {
  sendReply = 502;
  await sendPoll();
  const vlad = await askMove();
  await vlad.confirm();
  assert.equal(moves().length, 1);
  assert.match(moves()[0], /07:45/);
  assert.doesNotMatch(moves()[0], /sondaj/i);
});

test("cardul și reminderul nu spun că sondajul n-a plecat când e în grup fără id salvat", async () => {
  await unsavedInGroup();
  const vlad = await organizerChat();
  await vlad.ask("/antrenament mâine");
  assert.match(vlad.heard.at(-1)!, /Sondajul poate fi în grup sau pe drum: încă nu e salvat/);
  await vlad.ask("/reaminteste mâine");
  assert.match(vlad.heard.at(-1)!, /nu e încă salvat, deci botul nu trimite reminderul/);
});

// ── Ticul salvează id-ul cât se citește ziua ────────────────────────────────

// O singură dată, între rândul citit și voturile lui.
function onceOnVotesRead(run: () => Promise<void>) {
  const real = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    if (String(input instanceof Request ? input.url : input).includes("/attendance?")) {
      globalThis.fetch = real;
      await run();
    }
    return real(input, init);
  };
}
// Ticul scrie id-ul în timpul citirii de după scrierea zilei.
const saveDuringReread = () => {
  beforeStatusWrite = async () => onceOnVotesRead(async () => { saveDown = false; await saveUnsavedPolls(); });
};

test("/muta, iar ticul salvează id-ul cât se recitește ziua: grupul aude mutarea o dată", async () => {
  await unsavedInGroup();
  const vlad = await askMove();
  saveDuringReread();
  await vlad.confirm();
  await botTick();
  await botTick();
  assert.equal(row.poll_message_id, message, "id-ul s-a salvat în timpul citirii");
  assert.equal(moves().length, 1);
  assert.match(vlad.heard.at(-1)!, /Grupul a fost anunțat/);
});

test("/anuleaza, iar ticul salvează id-ul cât se recitește ziua: anunțul pleacă din comandă, cu motivul", async () => {
  await unsavedInGroup();
  const vlad = await organizerChat();
  await vlad.ask("/anuleaza mâine ploaie");
  saveDuringReread();
  await vlad.confirm();
  await botTick();
  await botTick();
  assert.equal(cancels().length, 1);
  assert.match(cancels()[0], /Motiv: ploaie/);
  assert.match(vlad.heard.at(-1)!, /Grupul a fost anunțat/);
});

// O singură dată, după ce rândurile au fost citite și înainte să ajungă la bot.
function onceAfterRowsRead(run: () => Promise<void>) {
  const real = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const response = await real(input, init);
    if (String(input instanceof Request ? input.url : input).includes("order=session_date")) {
      globalThis.fetch = real;
      await run();
    }
    return response;
  };
}

test("cardul citit chiar când se salvează id-ul nu spune că sondajul n-a plecat", async () => {
  await unsavedInGroup();
  const vlad = await organizerChat();
  // Prima citire a comenzii e pentru dată; a doua e a cardului.
  onceAfterRowsRead(async () => {
    onceAfterRowsRead(async () => { saveDown = false; await saveUnsavedPolls(); });
  });
  await vlad.ask("/antrenament mâine");
  assert.equal(row.poll_message_id, message, "id-ul s-a salvat în timpul citirii");
  assert.doesNotMatch(vlad.heard.at(-1)!, NEVER_SENT);
  assert.doesNotMatch(vlad.heard.at(-1)!, /Botul nu știe/);
});

// ── Ziua schimbată din nou cât comanda așteaptă sondajul ────────────────────

async function confirmWhileOnItsWay(command: string, meanwhile: () => void, before: () => void = () => {}) {
  const poll = await onItsWay();
  before();
  const vlad = await organizerChat();
  await vlad.ask(command);
  const confirming = vlad.confirm();
  await pause(20);
  meanwhile();
  await poll.arrive();
  await confirming;
  return vlad;
}

test("/muta, iar adminul anulează cât așteaptă sondajul: fără „Mutat”, organizatorul citește că e anulat", async () => {
  const vlad = await confirmWhileOnItsWay("/muta mâine 07:45", () => admin("cancelled"));
  assert.equal(moves().length, 0);
  assert.match(vlad.heard.at(-1)!, /a fost anulat, deci mutarea n-a fost anunțată/);
  assert.doesNotMatch(vlad.heard.at(-1)!, /Grupul a fost anunțat/);
  await botTick();
  await botTick();
  assert.deepEqual([moves().length, cancels().length], [0, 1]);
  assert.match(cancels()[0], /07:45/);
  assert.match(shown.get(message)!, /ANULAT[\s\S]*07:45/);
});

test("/anuleaza, iar adminul reactivează cât așteaptă sondajul: organizatorul citește că e reactivat", async () => {
  const vlad = await confirmWhileOnItsWay("/anuleaza mâine", () => admin("scheduled"));
  assert.deepEqual(notices, []);
  assert.match(vlad.heard.at(-1)!, /a fost reactivat, deci botul n-a anunțat anularea/);
});

test("/reactiveaza, iar adminul anulează cât așteaptă sondajul: organizatorul citește că e anulat", async () => {
  const vlad = await confirmWhileOnItsWay("/reactiveaza mâine", () => admin("cancelled"), () => admin("cancelled"));
  assert.deepEqual(returns(), []);
  assert.match(vlad.heard.at(-1)!, /a fost anulat din nou, deci botul n-a anunțat reactivarea/);
});

// Grupul a citit „Anulat”, adminul reactivează, /muta vine înaintea ticului.
async function moveRightAfterReturn(saveFirst: boolean) {
  await unsavedInGroup();
  admin("cancelled");
  await botTick();
  admin("scheduled");
  if (saveFirst) {
    saveDown = false;
    await saveUnsavedPolls();
  }
  const vlad = await askMove();
  await vlad.confirm();
  await botTick();
  await botTick();
  assert.deepEqual(notices.map((text) => /(Anulat|Reactivat|Mutat):/.exec(text)?.[1]), ["Anulat", "Reactivat", "Mutat"]);
  assert.equal(vlad.heard.at(-1)!.match(/Grupul a fost anunțat/g)?.length, 1);
}

test("anulat, reactivat, apoi /muta înainte de tic: grupul citește reactivarea înaintea mutării", () => moveRightAfterReturn(false));

test("la fel, cu id-ul salvat înaintea mutării: aceeași ordine", () => moveRightAfterReturn(true));

// ── Telegram n-a confirmat sondajul ─────────────────────────────────────────

const UNKNOWN = /Botul nu știe dacă sondajul[^\n]*a ajuns în grup/;

test("sondaj neconfirmat: cardul și reminderul spun că botul nu știe, nu că nu e încă salvat", async () => {
  sendReply = 502;
  await sendPoll();
  const vlad = await organizerChat();
  await vlad.ask("/antrenament mâine");
  assert.match(vlad.heard.at(-1)!, UNKNOWN);
  assert.doesNotMatch(vlad.heard.at(-1)!, /încă nu e salvat/);
  await vlad.ask("/reaminteste mâine");
  assert.match(vlad.heard.at(-1)!, UNKNOWN);
  assert.doesNotMatch(vlad.heard.at(-1)!, /nu e încă salvat/);
  await vlad.ask("/muta mâine 07:45");
  assert.match(vlad.heard.at(-1)!, /anunțul pleacă, dar botul nu știe dacă sondajul a ajuns acolo/);
});

// ── După o repornire: ziua are rând, botul nu mai ține minte nimic ──────────

const NOTHING_SENT = /nu pleacă nimic/;

async function afterRestart() {
  await unsavedInGroup();
  forgetUnlisted(row.session_date); // ce uită procesul nou
  return organizerChat();
}

test("după repornire, cardul și reminderul spun că botul nu știe", async () => {
  const vlad = await afterRestart();
  for (const command of ["/antrenament mâine", "/reaminteste mâine"]) {
    await vlad.ask(command);
    assert.match(vlad.heard.at(-1)!, UNKNOWN);
    assert.doesNotMatch(vlad.heard.at(-1)!, NEVER_SENT);
  }
});

for (const [command, undo] of [["/muta mâine 07:45", "scheduled"], ["/anuleaza mâine", "scheduled"], ["/reactiveaza mâine", "cancelled"]]) {
  test(`după repornire, ${command.split(" ")[0]} spune că botul nu anunță și trimite la grup`, async () => {
    const vlad = await afterRestart();
    row.status = undo;
    await vlad.ask(command);
    assert.match(vlad.heard.at(-1)!, /nu știe dacă sondajul e acolo. Verifică grupul/);
    assert.doesNotMatch(vlad.heard.at(-1)!, NEVER_SENT);
    assert.doesNotMatch(vlad.heard.at(-1)!, NOTHING_SENT);
    await vlad.confirm();
    assert.deepEqual(notices, []);
    assert.match(vlad.heard.at(-1)!, /Botul n-a anunțat nimic în grup/);
  });
}

// ── Redesenarea cade, sau sondajul și comanda se ating ──────────────────────

const REDRAW_FAILED = /redesenarea sondajului \(cod /;

test("/muta după „Anulat”, cu redesenarea căzută: grupul citește tot reactivarea, apoi mutarea", async () => {
  await unsavedInGroup();
  admin("cancelled");
  await botTick();
  admin("scheduled");
  saveDown = false;
  await saveUnsavedPolls();
  const vlad = await askMove();
  editDown = true;
  await vlad.confirm();
  await botTick();
  assert.deepEqual(notices.map((text) => /(Anulat|Reactivat|Mutat):/.exec(text)?.[1]), ["Anulat", "Reactivat", "Mutat"]);
  assert.match(vlad.heard.at(-1)!, REDRAW_FAILED);
  assert.doesNotMatch(vlad.heard.at(-1)!, /anunțul \(cod /);
});

test("/muta depășit de o anulare, cu redesenarea căzută: organizatorul citește amândouă", async () => {
  const vlad = await confirmWhileOnItsWay("/muta mâine 07:45", () => {
    admin("cancelled");
    editDown = true;
  });
  assert.equal(moves().length, 0);
  assert.match(vlad.heard.at(-1)!, /a fost anulat, deci mutarea n-a fost anunțată/);
  assert.match(vlad.heard.at(-1)!, REDRAW_FAILED);
});

// Rândul vine de la o probă rezervată, iar sondajul programat pleacă imediat după „Confirmă”.
for (const command of ["/muta mâine 07:45", "/anuleaza mâine"]) {
  test(`${command.split(" ")[0]}, iar sondajul pleacă după „Confirmă”: organizatorul citește doar că grupul a fost anunțat`, async () => {
    forgetUnlisted(row.session_date);
    const vlad = await organizerChat();
    await vlad.ask(command);
    assert.match(vlad.heard.at(-1)!, /nu știe dacă sondajul e acolo/);
    beforeStatusWrite = async () => { await sendPoll(); };
    await vlad.confirm();
    assert.equal(notices.length, 1);
    assert.match(vlad.heard.at(-1)!, /Grupul a fost anunțat/);
    assert.doesNotMatch(vlad.heard.at(-1)!, /n-a anunțat nimic/);
  });
}

// Ticul scrie id-ul chiar înaintea organizatorului, iar ultima lui verificare
// răspunde târziu: cât se recitește ziua, sau abia după comandă.
function saveAnsweringLate(duringReread: boolean) {
  const answer = held();
  let saving = Promise.resolve();
  const finish = async () => {
    answer.release();
    await saving;
  };
  beforeStatusWrite = async () => {
    saveDown = false;
    const real = globalThis.fetch;
    globalThis.fetch = async (input, init) => {
      const response = await real(input, init);
      if (String(input instanceof Request ? input.url : input).includes("/bot_actions?")) {
        globalThis.fetch = real;
        await answer.until;
      }
      return response;
    };
    saving = saveUnsavedPolls();
    await pause(10);
    if (duringReread) onceOnVotesRead(finish);
  };
  return finish;
}

for (const duringReread of [true, false]) {
  for (const [command, cancelledBefore] of [["/anuleaza mâine ploaie", false], ["/reactiveaza mâine", true]] as const) {
    const when = duringReread ? "cât se recitește ziua" : "după comandă";
    test(`${command.split(" ")[0]}, iar salvarea id-ului răspunde ${when}: grupul aude o dată`, async () => {
      await unsavedInGroup();
      if (cancelledBefore) {
        admin("cancelled");
        await botTick();
      }
      const vlad = await organizerChat();
      await vlad.ask(command);
      const finish = saveAnsweringLate(duringReread);
      await vlad.confirm();
      await finish();
      await botTick();
      await botTick();
      assert.equal(row.poll_message_id, message);
      const told = cancelledBefore ? returns() : cancels();
      assert.equal(told.length, 1);
      if (!cancelledBefore) assert.match(told[0], /Motiv: ploaie/);
      assert.match(vlad.heard.at(-1)!, /Grupul a fost anunțat/);
    });
  }
}

// ── Zilele obișnuite ────────────────────────────────────────────────────────
// Ultimele din fișier: botul ține minte ziua al cărei rând l-a creat el.

test("zi fără rând: propozițiile de până acum", async () => {
  noRow = true;
  forgetUnlisted(row.session_date);
  const vlad = await organizerChat();
  await vlad.ask("/antrenament mâine");
  assert.match(vlad.heard.at(-1)!, NEVER_SENT);
  await vlad.ask("/anuleaza mâine");
  assert.match(vlad.heard.at(-1)!, NOTHING_SENT);
});

test("rândul creat de /muta înainte de sondaj: cardul spune în continuare că n-a plecat", async () => {
  noRow = true;
  forgetUnlisted(row.session_date);
  const vlad = await askMove();
  await vlad.confirm();
  await vlad.ask("/antrenament mâine");
  assert.match(vlad.heard.at(-1)!, NEVER_SENT);
});

test("sondaj refuzat de Telegram pentru o zi fără rând: cardul spune că n-a plecat", async () => {
  noRow = true;
  forgetUnlisted(row.session_date);
  sendReply = 400;
  await sendPoll();
  const vlad = await organizerChat();
  await vlad.ask("/antrenament mâine");
  assert.match(vlad.heard.at(-1)!, NEVER_SENT);
});
