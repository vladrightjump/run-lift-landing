// Applies what `decide` / `queuedNotice` decided (KTD2–KTD4 in the
// training-day plan). One executor for both doors: a confirmed action from an
// organizer's private chat, and a cancel/reactivation queued from /admin.
//
// The database is the truth: a Telegram failure after the row is written does
// not undo the row; it comes back to the organizer as the step and a code.

import { withTrainingLink } from './training-dms.js';
import { createAdminClient } from "../lib/supabase.js";
import { editMessageText, isUnchangedEdit, sendMessage } from "../lib/telegram.js";
import { DEFAULT_CONFIG, getBotConfig } from "../lib/config.js";
import { localWeekdayAndTime, todayInTz } from "../lib/tz.js";
import { pollKeyboard, renderPoll, wordingFromCopy } from "../lib/poll-text.js";
import {
  moveEffects,
  noticeEffects,
  overtakenText,
  queuedNotice,
  type AuditAction,
  type Decision,
  type Effect,
  type People,
} from "../lib/day-actions.js";
import { hhmm, sessionOn, targetSession, type SessionRow, type Snapshot } from "../lib/sessions.js";
import {
  forgetUnlisted, noteCreated, pendingDays, pollPending, savePending, sendPoll, sendSettled, sendUnderWay, UNCONFIRMED,
  unlistedDays, unlistedPoll, unsavedPoll,
} from "./send-poll.js";
import { alertAdmins } from "../lib/notify.js";
import { botFailure, failureRef } from "../lib/log.js";
import {
  copiesToRestore, copyRestored, copyStruck, nextPollEdit, oweRedraw, pollAccepted, pollNotAccepted, pollReplaced, redrawRead, shownDay,
} from "../lib/poll-drawn.js";

type WriteEffect = Extract<Effect, { kind: "write" }>;

export interface AuditRow {
  action: AuditAction;
  status: "done" | "failed";
  result: string;
  payload: Record<string, string>;
}

// Everything the executor touches outside itself. Each step returns an error
// message, or null when it worked. Tests pass fakes.
export interface Ports {
  state(date: string | null): Promise<{ snapshot: Snapshot; people: People }>;
  write(e: WriteEffect): Promise<string | null>;
  postPoll(date: string, asked?: number): Promise<string | null>;
  redrawPoll(date: string): Promise<string | null>;
  send(html: string): Promise<string | null>;
  audit(row: AuditRow): Promise<void>;
}

export interface Origin {
  source: "telegram" | "admin";
  organizer: string | null;
  asked?: number; // when the organizer confirmed, before the checks
}

const STEP_NAMES: Record<Effect["kind"], string> = {
  write: "scrierea în bază",
  postPoll: "sondajul",
  redrawPoll: "redesenarea sondajului",
  send: "anunțul",
};

const STEP_DEPENDENCY: Record<Effect["kind"], "supabase" | "telegram"> = {
  write: "supabase",
  postPoll: "telegram",
  redrawPoll: "telegram",
  send: "telegram",
};

// A failed step, logged under a code. `detail` is the reason a port returned
// (a Telegram or database description) and goes only into the bot_actions
// row; the text of a thrown error is kept nowhere.
interface StepFailure {
  step: string;
  ref: string;
  detail: string | null;
}

async function runEffect(e: Effect, ports: Ports, asked?: number): Promise<StepFailure | null> {
  const started = performance.now();
  let detail: string | null;
  let error: unknown = null;
  try {
    if (e.kind === "write") detail = await ports.write(e);
    else if (e.kind === "postPoll") detail = await ports.postPoll(e.date, asked);
    else if (e.kind === "redrawPoll") detail = await ports.redrawPoll(e.date);
    else detail = await ports.send(e.html);
    if (!detail) return null;
  } catch (err) {
    // A thrown error (Telegram unreachable, bad JSON, a failed read) counts
    // as that step's failure, like a returned one.
    detail = null;
    error = err;
  }
  const ref = failureRef(`day_ops.${e.kind}`, STEP_DEPENDENCY[e.kind], started, error);
  return { step: STEP_NAMES[e.kind], ref, detail };
}

async function runEffects(effects: Effect[], ports: Ports, asked?: number): Promise<StepFailure[]> {
  const failures: StepFailure[] = [];
  for (const e of effects) {
    const failure = await runEffect(e, ports, asked);
    if (!failure) continue;
    failures.push(failure);
    if (e.kind === "write") break; // nothing after it makes sense without the row
  }
  return failures;
}

const forOrganizer = (f: StepFailure) =>
  f.detail === UNCONFIRMED ? f.detail : `${f.step} (cod ${f.ref})`;
const forJournal = (fs: StepFailure[]) =>
  fs.map((f) => `${f.step}: ${f.detail ?? "eroare"} (cod ${f.ref})`).join("; ");

// ── A poll the database has no id for ───────────────────────────────────────

// Days a confirmed action is on: the tick leaves them to it, with its reason.
const held = new Set<string>();

// What the group was told, or null when there was nothing to say. `overtaken`:
// the day was changed again under a confirmed action, which then said nothing.
type Told = { cancelled: boolean; failures: StepFailure[]; overtaken?: true } | null;

// The group reads no second "Anulat" without a "Reactivat" between them.
const withoutRepeat = (kind: "cancel" | "reactivate", date: string, effects: Effect[]): Effect[] =>
  kind === "cancel" && unlistedPoll(date)?.toldCancelled ? effects.filter((e) => e.kind !== "send") : effects;

// Tells the group what became of such a day, once for each change: after the
// send under way, and only for what the group has not read. Both doors use it:
// a confirmed action of an organizer, and the tick for a change made in /admin.
// `confirmed`: the change a confirmed action has just written.
async function tellUnlisted(date: string, reason: string | null, ports: Ports, confirmed?: "cancel" | "reactivate"): Promise<Told> {
  await sendSettled(date);
  const noted = unlistedPoll(date);
  if (!noted && !confirmed) return null;
  const read = async () => ({ saved: unlistedPoll(date)?.savedCancelled, ...(await ports.state(date)) });
  let seen = await read();
  // The id saved while a confirmed action reads the day: it reads once more, so
  // it tells this itself, with its reason, and does not leave it to the tick.
  const meanwhile = unlistedPoll(date);
  if (confirmed && meanwhile && meanwhile.savedCancelled !== seen.saved) seen = await read();
  const { saved, snapshot, people } = seen;
  // The save may drop the note while the day is read: a confirmed action keeps
  // the one it saw, as a move does.
  const poll = unlistedPoll(date) ?? (confirmed ? noted : undefined);
  const t = sessionOn(snapshot, date);
  const cancelled = t?.status === "cancelled";
  // The queue or the next tick speaks for a day changed again meanwhile.
  if (confirmed && t && cancelled !== (confirmed === "cancel")) return { cancelled, failures: [], overtaken: true };
  // No note of the day, yet its poll is saved: the id landed between the read
  // that decided and the write, so this action is still to be announced.
  if (!noted) {
    if (!t?.pollSent) return null;
    const effects = noticeEffects(cancelled ? "cancel" : "reactivate", t, people, reason);
    return { cancelled, failures: await runEffects(effects, ports) };
  }
  // For the tick. The id saved during the read: the next one reads a day that is
  // not older.
  if (!poll || poll.savedCancelled !== saved) return null;
  // Gone, or another row; or a day changed again after the id was saved, which
  // queued its own notice.
  if (!t?.row || t.row.id !== poll.sessionId || (saved !== undefined && saved !== cancelled)) {
    forgetUnlisted(date);
    return null;
  }
  // Saved, as the admin's SQL sees it. With the write's answer lost, the retry
  // still has to settle what changed before it. A confirmed action says its own
  // change now: the answer may still drop the note.
  if (!confirmed && saved === undefined && t.pollSent) {
    if (!savePending(poll.sessionId)) forgetUnlisted(date);
    return null;
  }
  if (cancelled === poll.toldCancelled) return null;
  poll.toldCancelled = cancelled; // before sending: never twice
  if (saved !== undefined) forgetUnlisted(date);
  const effects = noticeEffects(cancelled ? "cancel" : "reactivate", { ...t, pollSent: true }, people, reason, poll.confirmed);
  return { cancelled, failures: await runEffects(effects, ports) };
}

// A move of such a day. The database keeps nothing the tick could tell it from,
// so it is said here or not at all.
async function tellUnlistedMove(date: string, moved: string[], ports: Ports): Promise<Told> {
  await sendSettled(date);
  // A tick may save the id, and drop the note, while the day is read.
  const before = unlistedPoll(date);
  const { snapshot, people } = await ports.state(date);
  const t = sessionOn(snapshot, date);
  if (!t) return null;
  // Cancelled while the move waited: the poll takes the new time, the group reads no "Mutat".
  if (t.status === "cancelled") {
    const redraw = await runEffects([{ kind: "redrawPoll", date }], ports);
    return { cancelled: true, failures: redraw, overtaken: true };
  }
  const live = unlistedPoll(date);
  const note = live ?? before;
  const noted = !!note && note.sessionId === t.row?.id;
  // The id may have been saved since the read that decided.
  if (!t.pollSent && !noted) return null;
  const pointable = t.pollSent || !!note?.confirmed;
  // The group last read "Anulat": it hears the day is on again before it hears of the move.
  if (live && live.sessionId === t.row?.id && live.toldCancelled && !(live.savedCancelled === undefined && t.pollSent)) {
    live.toldCancelled = false; // before sending: never twice
    if (live.savedCancelled !== undefined) forgetUnlisted(date);
    const back = noticeEffects("reactivate", { ...t, pollSent: true }, people, null, pointable);
    const failures = await runEffects(back, ports);
    // Without that notice the move waits. A redraw that failed is not in the way:
    // the move redraws again and says how it went.
    if (failures.some((f) => f.step === STEP_NAMES.send)) return { cancelled: false, failures };
  }
  return { cancelled: false, failures: await runEffects(moveEffects(date, moved, people, pointable), ports) };
}

// What /admin changed on such a day. A failed read is tried at the next tick; a
// notice that fails is not sent again, and the organizers hear it.
export async function tellUnlistedDays(ports: Ports = realPorts()): Promise<void> {
  for (const date of unlistedDays()) {
    if (held.has(date) || sendUnderWay(date)) continue;
    const started = performance.now();
    try {
      const told = await tellUnlisted(date, null, ports);
      if (!told) continue;
      const action: AuditAction = told.cancelled ? "cancel_session" : "reactivate_session";
      const failed = told.failures.length > 0;
      if (failed) await alertAdmins(`⚠️ Acțiune eșuată: ${action} (cod ${told.failures[0].ref}). Detaliul e în admin.`);
      await ports.audit({
        action,
        status: failed ? "failed" : "done",
        result: failed ? forJournal(told.failures) : "anunțat",
        payload: { sursa: "admin", data: date },
      });
    } catch (err) {
      botFailure("day_ops.tell_unlisted", "supabase", started, err, "failed", { sessionDate: date });
    }
  }
}

export async function execute(
  d: Extract<Decision, { ok: true }>,
  ports: Ports,
  origin: Origin,
): Promise<{ ok: boolean; failures: string[]; announced?: boolean; overtaken?: string }> {
  const { action, date } = d.audit;
  // With no saved poll `decide` has no notice to give; the bot may know better.
  const silent = !d.effects.some((e) => e.kind === "send");
  const unsaved = silent && (action === "cancel_session" || action === "reactivate_session");
  // A move `decide` can't see, or of a day whose group last read "Anulat": that
  // day is said to be on again first, so the move's own notice waits.
  const unsavedMove = action === "move_session" && (silent || unlistedPoll(date)?.toldCancelled) ? d.moved : undefined;
  if (unsaved || unsavedMove) held.add(date);
  const pending = pollPending(date);
  const kind = action === "cancel_session" ? "cancel" : "reactivate";
  // With a saved poll `decide` gives the notice, and nothing is left to remember.
  const announces = !unsaved && (action === "cancel_session" || action === "reactivate_session");
  let failures: StepFailure[];
  let announced = false;
  let overtaken: string | undefined;
  try {
    const effects = announces ? withoutRepeat(kind, date, d.effects)
      : unsavedMove ? d.effects.filter((e) => e.kind === "write") : d.effects;
    failures = await runEffects(effects, ports, origin.asked);
    if (announces && !failures.length) forgetUnlisted(date);
    if ((unsaved || unsavedMove) && !failures.length) {
      const started = performance.now();
      const telling = unsavedMove
        ? tellUnlistedMove(date, unsavedMove, ports)
        : tellUnlisted(date, d.audit.detail.motiv ?? null, ports, kind);
      // The day is written: a read that fails here leaves a cancel or a
      // reactivation to the tick, which has only the days still noted. For a
      // move, or without a note, the organizer hears it.
      const told = await telling.catch((err): Told => {
        const ref = failureRef("day_ops.tell_unlisted", "supabase", started, err, { sessionDate: date });
        const noted = !!unlistedPoll(date);
        const lost = unsavedMove ? noted || pending : !noted && pending;
        return lost ? { cancelled: false, failures: [{ step: STEP_NAMES.send, ref, detail: null }] } : null;
      });
      failures = told?.failures ?? [];
      if (told?.overtaken) overtaken = overtakenText(action, date);
      // With a saved poll `done` already says the group was told.
      else announced = silent && !!told && !failures.some((f) => f.step === STEP_NAMES.send);
    }
  } finally {
    if (unsaved || unsavedMove) held.delete(date);
  }
  const auditStarted = performance.now();
  try {
    await ports.audit({
      action: d.audit.action,
      status: failures.length ? "failed" : "done",
      result: failures.length ? forJournal(failures) : overtaken ? "depășită: starea s-a schimbat între timp" : "ok",
      payload: {
        sursa: origin.source,
        ...(origin.organizer ? { organizator: origin.organizer } : {}),
        data: d.audit.date,
        ...d.audit.detail,
      },
    });
  } catch (err) {
    // The journal never decides whether the action happened (KTD3).
    botFailure("day_ops.audit", "supabase", auditStarted, err);
  }
  return {
    ok: failures.length === 0,
    failures: failures.map(forOrganizer),
    ...(announced ? { announced } : {}),
    ...(overtaken ? { overtaken } : {}),
  };
}

// A `cancel_session` / `reactivate_session` row queued by /admin.
export async function runQueuedNotice(
  row: { action: string; payload: Record<string, unknown> | null },
  ports: Ports,
): Promise<{ ok: boolean; result: string }> {
  const date = typeof row.payload?.data === "string" ? row.payload.data : null;
  if (!date) return { ok: false, result: "fără dată în payload" };
  const reason = typeof row.payload?.motiv === "string" ? row.payload.motiv : null;
  const kind = row.action === "cancel_session" ? "cancel" : "reactivate";
  let state: Awaited<ReturnType<Ports["state"]>>;
  const started = performance.now();
  try {
    state = await ports.state(date);
  } catch (err) {
    // Not "depășită": the row is marked failed and the admins are told.
    const ref = failureRef("day_ops.state", "supabase", started, err, { sessionDate: date });
    // The day is already written: a later tick shows it on the poll.
    oweRedraw(date);
    return { ok: false, result: `citirea stării a eșuat (cod ${ref})` };
  }
  const q = queuedNotice(kind, state.snapshot, state.people, date, reason);
  const effects = withoutRepeat(kind, date, q.effects);
  const failures = await runEffects(effects, ports);
  // The SQL queued it: from here the queue speaks for the day.
  if (q.effects.length) forgetUnlisted(date);
  const result = effects.length < q.effects.length ? "grupul știe deja de anulare" : q.result;
  return failures.length ? { ok: false, result: forJournal(failures) } : { ok: true, result };
}

// ── The real ports: Supabase and the Telegram group ─────────────────────────

const SESSION_COLUMNS =
  "id, session_date, starts_at, location, status, poll_message_id, poll_wording";

type Supabase = ReturnType<typeof createAdminClient>;

interface AttRow {
  member_id: string;
  response: "yes" | "no";
  member: { full_name: string; telegram_user_id: number | null } | null;
}

// A session's votes, with each voter's name and Telegram account.
async function attendanceOf(supabase: Supabase, sessionId: string, signal?: AbortSignal): Promise<AttRow[]> {
  const query = supabase
    .from("attendance")
    .select("member_id, response, member:members(full_name, telegram_user_id)")
    .eq("session_id", sessionId);
  const { data, error } = await (signal ? query.abortSignal(signal) : query);
  if (error) throw Object.assign(new Error(error.message), { code: error.code });
  return (data ?? []) as unknown as AttRow[];
}

const nameOf = (a: AttRow) => a.member?.full_name ?? "necunoscut";

// The poll of a session, as it should look now (KTD9, KTD10): its own time and
// place, the wording it went out with, its votes, and ANULAT when cancelled.
// `read` is the edit's number (lib/poll-drawn.ts), taken before `session` was read.
// `copy`: not the saved poll. Cancelled, it keeps its buttons (they take no vote),
// so it still works when the day is on again, even after a restart.
export async function renderSessionPoll(
  supabase: Supabase,
  session: SessionRow,
  read: number,
  signal?: AbortSignal,
  copy = false,
): Promise<ReturnType<typeof renderPoll> & { read: number; shown: string; struckDay?: string; isCopy?: boolean }> {
  const att = await attendanceOf(supabase, session.id, signal);
  const wording = wordingFromCopy(session.poll_wording);
  const cancelled = session.status === "cancelled";
  const view = renderPoll({
    sessionId: session.id,
    date: session.session_date,
    time: hhmm(session.starts_at),
    location: session.location,
    wording,
    yes: att.filter((a) => a.response === "yes").map(nameOf),
    no: att.filter((a) => a.response === "no").map(nameOf),
    cancelled,
  });
  const struckDay = cancelled ? session.session_date : undefined; // the view says ANULAT
  if (!copy || !cancelled) return { ...view, read, shown: shownDay(session), struckDay };
  // Marked apart: should this message become the saved poll, the buttons go.
  return { ...view, keyboard: pollKeyboard(session.id, wording), read, shown: `${shownDay(session)}+`, struckDay, isCopy: true };
}

// Edits a group poll and remembers what Telegram answered (lib/poll-drawn.ts).
export async function editGroupPoll(
  chatId: number | string,
  messageId: number,
  view: Awaited<ReturnType<typeof renderSessionPoll>>,
  signal?: AbortSignal,
) {
  const edit = view.read;
  // Before the answer: a newer poll may take this one's place meanwhile, and an
  // edit with no answer may have landed.
  if (view.struckDay) copyStruck(messageId, view.struckDay);
  if (view.isCopy) pollReplaced(messageId);
  let reply: Awaited<ReturnType<typeof editMessageText>>;
  try {
    reply = await editMessageText(chatId, messageId, view.text, {
      parse_mode: "HTML",
      reply_markup: { inline_keyboard: withTrainingLink(view.keyboard) },
    }, signal);
  } catch (error) {
    pollNotAccepted(messageId, edit);
    throw error;
  }
  if (reply.ok || isUnchangedEdit(reply)) {
    pollAccepted(messageId, edit, view.shown);
    // Again after the answer: an open edit may have been accepted in between.
    if (view.struckDay) copyStruck(messageId, view.struckDay);
    else copyRestored(messageId);
  } else pollNotAccepted(messageId, edit, reply);
  return reply;
}

async function loadState(
  supabase: Supabase,
  date: string | null,
): Promise<{ snapshot: Snapshot; people: People }> {
  // With nothing read since the start the card still opens: rows win over the
  // settings, an extra shows its time and place before "Confirmă", and the
  // poll refuses on its own (send-poll).
  const cfg = (await getBotConfig()) ?? DEFAULT_CONFIG;
  const today = todayInTz();
  const pendingBefore = pendingDays();
  // A failed read throws: an empty snapshot would look like "no poll in the
  // group" and quietly skip a notice.
  const { data: rows, error } = await supabase
    .from("training_sessions")
    .select(SESSION_COLUMNS)
    .gte("session_date", today)
    .order("session_date", { ascending: true })
    .limit(40);
  if (error) throw new Error(error.message);
  const snapshot: Snapshot = {
    today,
    now: localWeekdayAndTime().hhmm,
    pollDays: cfg.pollDays,
    trainingTime: cfg.trainingTime,
    location: cfg.location,
    sessions: (rows ?? []) as SessionRow[],
  };

  const target = targetSession(snapshot, date);
  if (target?.row && !target.row.poll_message_id) {
    target.row.unsaved_poll = unsavedPoll(target.date, target.row.id, pendingBefore.includes(target.date));
  }
  const people: People = { yes: [], no: [], silent: [] };
  if (!target) return { snapshot, people };

  const [att, { data: active, error: activeErr }] = await Promise.all([
    target.row ? attendanceOf(supabase, target.row.id) : Promise.resolve([] as AttRow[]),
    supabase
      .from("telegram_training_members")
      .select("id, full_name, telegram_user_id")
      .eq("status", "active")
      .not("telegram_user_id", "is", null)
      .order("full_name"),
  ]);
  if (activeErr) throw new Error(activeErr.message);
  const answered = new Set<string>();
  for (const a of att) {
    answered.add(a.member_id);
    const p = { name: nameOf(a), telegramId: a.member?.telegram_user_id ?? null };
    (a.response === "yes" ? people.yes : people.no).push(p);
  }
  people.silent = ((active ?? []) as { id: string; full_name: string }[])
    .filter((m) => !answered.has(m.id))
    .map((m) => m.full_name);
  return { snapshot, people };
}

// The older copies left ANULAT, once the day is on again. One that fails stays
// remembered for a later redraw (editGroupPoll forgets the ones it opens).
async function restoreCopies(supabase: Supabase, group: string, session: SessionRow, read: number): Promise<void> {
  if (session.status === "cancelled") return;
  for (const messageId of copiesToRestore(session.session_date, session.poll_message_id)) {
    const started = performance.now();
    try {
      await editGroupPoll(group, messageId, await renderSessionPoll(supabase, session, read));
    } catch (err) {
      botFailure("poll.restore_copy", "telegram", started, err, "failed", { sessionDate: session.session_date });
    }
  }
}

export function realPorts(): Ports {
  const supabase = createAdminClient();
  const group = process.env.TELEGRAM_GROUP_CHAT_ID;

  return {
    state: (date) => loadState(supabase, date),

    async write(e) {
      if (e.insert) {
        const ins = await supabase
          .from("training_sessions")
          .insert({ session_date: e.date, ...e.insert });
        if (!ins.error) {
          noteCreated(e.date);
          return null;
        }
        // 23505: someone created the row meanwhile — change it instead.
        if (ins.error.code !== "23505") return ins.error.message;
      }
      const upd = await supabase.from("training_sessions").update(e.fields).eq("session_date", e.date);
      return upd.error?.message ?? null;
    },

    async postPoll(date, asked) {
      const r = await sendPoll({ date, force: true, asked });
      return r.ok ? null : (r.detail ?? "sondajul n-a plecat");
    },

    async redrawPoll(date) {
      if (!group) return "lipsește TELEGRAM_GROUP_CHAT_ID";
      const read = nextPollEdit();
      const { data, error } = await supabase
        .from("training_sessions")
        .select(SESSION_COLUMNS)
        .eq("session_date", date)
        .maybeSingle();
      if (error) {
        oweRedraw(date, read);
        return error.message;
      }
      const s = data as SessionRow | null;
      if (s) await restoreCopies(supabase, group, s, read);
      if (!s?.poll_message_id) {
        redrawRead(date, read);
        return null; // no poll in the group: nothing to redraw
      }
      const view = await renderSessionPoll(supabase, s, read).catch((err) => {
        oweRedraw(date, read);
        throw err;
      });
      redrawRead(date, read); // from here the edit is remembered by its message
      const r = await editGroupPoll(group, s.poll_message_id, view);
      if (r.ok || isUnchangedEdit(r)) return null;
      return r.description ?? "editarea a eșuat";
    },

    async send(html) {
      if (!group) return "lipsește TELEGRAM_GROUP_CHAT_ID";
      const r = await sendMessage(group, html, { parse_mode: "HTML" });
      return r.ok ? null : (r.description ?? "trimiterea a eșuat");
    },

    async audit(row) {
      const { error } = await supabase.from("bot_actions").insert({
        ...row,
        processed_at: new Date().toISOString(),
      });
      if (error) throw new Error(error.message);
    },
  };
}
