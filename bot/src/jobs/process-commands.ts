import { executeKick, KickRefused, kickPorts } from "../lib/kick-member.js";
import { botFailure, failureRef } from "../lib/log.js";
import { withinDeadline } from "../lib/deadline.js";
import { organizerIds } from "../lib/organizers.js";
import { createAdminClient } from "../lib/supabase.js";
import type { SupabaseClient } from "@supabase/supabase-js";
import { sendMessage } from "../lib/telegram.js";
import { fmtDate } from "../lib/format.js";
import { localMinuteInstant, shiftLocalDate, todayInTz, tomorrowInTz, ymdInTz } from "../lib/tz.js";
import { hhmm } from "../lib/sessions.js";
import { alertAdmins } from "../lib/notify.js";
import { sendPoll } from "./send-poll.js";
import { morningSummary } from "./morning-summary.js";
import { realPorts, runQueuedNotice } from "./day-ops.js";
import { editAll, editOrThrow } from "./inactivity-alert.js";
import type { ReviewView } from "../lib/inactivity-text.js";

// The inactivity cycle that asked for this kick, now settled — or null for a
// kick from the admin or /scoate. Never fails the command: on error the
// organizer still gets the usual DM.
async function inactivityKickResult(actionId: string, ok: boolean, result: string): Promise<ReviewView | null> {
  const started = performance.now();
  const { data, error } = await createAdminClient().rpc("inactivity_kick_result", {
    p_action: actionId, p_ok: ok, p_result: result,
  });
  if (error) {
    botFailure("commands.inactivity_kick_result", "supabase", started, error);
    return null;
  }
  return (data as ReviewView | null) ?? null;
}

export interface KickReportPorts {
  organizers: number[];
  kickResult(actionId: string, ok: boolean, result: string): Promise<ReviewView | null>;
  edit(chatId: number, messageId: number, text: string): Promise<void>;
  dm(chatId: number, text: string): Promise<unknown>;
}
// A kick asked from an inactivity alert reports in the alert itself (R8);
// any other kick DMs the organizer who asked, as before.
export async function reportKick(
  cmd: Pick<ActionRow, "id" | "telegram_user_id" | "payload">, ok: boolean, result: string, ports: KickReportPorts,
): Promise<void> {
  const review = await ports.kickResult(cmd.id, ok, result);
  if (review) {
    await editAll(review, ports.edit);
    return;
  }
  const actor = Number(cmd.payload?.organizator_id);
  if (ports.organizers.includes(actor)) {
    await ports.dm(actor, `${ok ? '✅' : '⚠️'} Scoatere Telegram ID ${cmd.telegram_user_id}: ${result}`).catch(() => {});
  }
}
const kickReportPorts = (): KickReportPorts => ({
  organizers: organizerIds(),
  kickResult: inactivityKickResult,
  edit: editOrThrow,
  dm: (chatId, text) => sendMessage(chatId, text),
});

interface ActionRow {
  id: string;
  action: string;
  member_id: string | null;
  telegram_user_id: number | null;
  payload: ({ html?: string } & Record<string, unknown>) | null;
  status?: string;
  created_at?: string;
}

// A queued command is about the day that was "tomorrow" when the organizer asked,
// however late the queue is read.
const askedDay = (cmd: ActionRow) =>
  cmd.created_at ? shiftLocalDate(ymdInTz(new Date(cmd.created_at)), 1) : tomorrowInTz();

const missingFunction = (error: { code?: string } | null) => !!error && ["PGRST202", "42883"].includes(error.code ?? "");

// Claims one row at a time through bot_claim_actions, so a command sent just
// before a crash is not sent again and a throw leaves only that row claimed; a
// row claimed over 5 minutes ago comes back once as `failed` ("neconfirmat").
// Without the function the queue is read as before.
// Three failed reads in a row alert the admins once, until a read succeeds.
let readFailures = 0;
async function readQueue(supabase: SupabaseClient): Promise<{ rows: ActionRow[]; claimed: boolean } | null> {
  const started = performance.now();
  const claim = await supabase.rpc("bot_claim_actions", { p_limit: 1 });
  const claimed = !missingFunction(claim.error);
  const { data, error } = claimed ? claim : await supabase
    .from("bot_actions")
    .select("id, action, member_id, telegram_user_id, payload, created_at")
    .eq("status", "pending")
    .order("created_at", { ascending: true })
    .limit(20);
  if (error) {
    botFailure("commands.read_queue", "supabase", started, error);
    readFailures += 1;
    if (readFailures === 3) await alertAdmins("⚠️ Botul nu poate citi coada de comenzi (de 3 ori la rând). Comenzile din admin așteaptă.");
    return null;
  }
  readFailures = 0;
  return { rows: (data ?? []) as ActionRow[], claimed };
}

const alertFailed = (action: string, ref: string) =>
  alertAdmins(`⚠️ Acțiune eșuată: ${action} (cod ${ref}). Detaliul e în admin.`);

// The tick waits this long for a queued poll, or a notice waiting on one.
const WAIT_MS = 10_000;

type Outcome = { ok: boolean; result: string };

// A forced poll, even if one was already in the group when it was asked.
async function queuedPoll(cmd: ActionRow, day: string): Promise<Outcome> {
  const asked = cmd.created_at ? Date.parse(cmd.created_at) : undefined;
  const r = await sendPoll({ date: day, force: true, asked, beforeStartOnly: true });
  if (!r.ok) return { ok: false, result: `failed: ${r.detail ?? "?"}` };
  return { ok: true, result: r.detail === "already-sent" ? "sondajul e deja în grup; n-am trimis altul" : "poll sent" };
}

// Closings the database has not heard, by command: the next ticks write them,
// before a claim turns the row "neconfirmat".
const unclosed = new Map<string, () => Promise<void>>();

// A claim that expired: the run that took the row never closed it, so it is not
// run again. A "send now" whose day has its poll saved is closed as done: on a
// failed row the admin offers "Reîncearcă", which would post a second one with
// no warning. "Trimite sondajul acum" still can, after the admin's warning.
async function closeExpired(supabase: SupabaseClient, cmd: ActionRow): Promise<void> {
  const started = performance.now();
  const retryLater = (error: unknown) => {
    botFailure("commands.close_expired", "supabase", started, error);
    unclosed.set(cmd.id, () => closeExpired(supabase, cmd));
  };
  let posted = false;
  if (cmd.action === "send_poll") {
    const { data, error } = await supabase
      .from("training_sessions").select("poll_message_id").eq("session_date", askedDay(cmd)).maybeSingle();
    if (error) return retryLater(error);
    posted = !!data?.poll_message_id;
    if (posted) {
      const { error: saveError } = await supabase
        .from("bot_actions")
        .update({ status: "done", result: "sondajul e în grup (comanda rămăsese neconfirmată)", processed_at: new Date().toISOString() })
        .eq("id", cmd.id);
      if (saveError) return retryLater(saveError);
    }
  }
  unclosed.delete(cmd.id);
  console.log(`[commands] ${cmd.action} #${cmd.id} → ${posted ? "done" : "unconfirmed"}`);
  if (!posted) await alertFailed(cmd.action, failureRef(`commands.${cmd.action}`, "bot", started, null));
}

// Drains pending rows from bot_actions and executes them. Called every tick.
//   kick_member — removes a user from the group (bot must be group admin)
//   send_poll   — posts a fresh poll to the group immediately ("send now")
//   cancel_session / reactivate_session — a day cancelled or reactivated in
//                 /admin: the row is already written; announce it in the group
//                 if its poll is out and the day is still in that state (KTD4)
// Failures are recorded in the row; the admins get a DM with a code.
// A row expired as "neconfirmat" only gets the DM.
let running = false;
export async function processCommands(): Promise<void> {
  if (running) return;
  running = true;
  try { await drainCommands(); } finally { running = false; }
}
async function drainCommands(): Promise<void> {
  const groupChatId = process.env.TELEGRAM_GROUP_CHAT_ID;
  if (!groupChatId) return;

  const supabase = createAdminClient();
  for (const again of [...unclosed.values()]) await again();
  for (let i = 0; i < 20; i += 1) {
    const queue = await readQueue(supabase);
    if (!queue) return;
    for (const cmd of queue.rows) await runCommand(supabase, groupChatId, cmd, queue.claimed);
    // The fallback read takes the whole batch at once; a claim stops once no fresh row comes back.
    if (!queue.claimed || !queue.rows.some((cmd) => cmd.status !== "failed")) return;
  }
}

async function runCommand(supabase: SupabaseClient, groupChatId: string, cmd: ActionRow, claimed: boolean): Promise<void> {
  if (cmd.status === "failed") return closeExpired(supabase, cmd);
  let ok = false;
  let result = "";
  let ref: string | null = null;
  const started = performance.now();
  // A command that may outlast the tick's wait.
  let slow: Promise<Outcome> | null = null;

  if (cmd.action === "kick_member" && cmd.telegram_user_id) {
    try {
      result = await executeKick(cmd, kickPorts(groupChatId));
      ok = true;
    } catch (err) {
      // The result reaches the organizer: a refusal as written, anything else as a code.
      if (err instanceof KickRefused) result = err.message;
      else {
        ref = failureRef("commands.kick_member", "bot", started, err);
        result = `Scoaterea a eșuat (cod ${ref}).`;
      }
    }
  } else if (cmd.action === "send_reminder") {
    // Gentle group nudge listing active members who haven't voted yet on
    // tomorrow's session. A failure keeps its reason in the row, where the
    // admin reads it.
    const day = askedDay(cmd);
    const passed = day < todayInTz();
    const isToday = day === todayInTz();
    const unread = (error: unknown) => {
      ref = failureRef("commands.send_reminder_read", "supabase", started, error);
      return `citirea bazei a eșuat (cod ${ref}); reminderul n-a plecat`;
    };
    const { data: sess, error: sessError } = passed ? { data: null, error: null } : await supabase
      .from("training_sessions")
      .select("id, status, starts_at")
      .eq("session_date", day)
      .maybeSingle();
    if (passed) {
      result = `antrenamentul cerut era pe ${fmtDate(day)}, zi care a trecut; reminderul n-a plecat`;
    } else if (sessError) {
      result = unread(sessError);
    } else if (!sess) {
      result = `no session for ${isToday ? "today" : "tomorrow"}`;
    } else if (sess.status === "cancelled") {
      result = `antrenamentul de ${isToday ? "azi" : "mâine"} e anulat; reminderul n-a plecat`;
    } else if (isToday && (localMinuteInstant(day, hhmm(String(sess.starts_at ?? ""))) ?? Infinity) <= Date.now()) {
      result = "antrenamentul de azi a început; reminderul n-a plecat";
    } else {
      const [{ data: att, error: attError }, { data: act, error: actError }] = await Promise.all([
        supabase.from("attendance").select("member_id").eq("session_id", sess.id),
        supabase.from("telegram_training_members").select("id, full_name").eq("status", "active"),
      ]);
      const voted = new Set((att ?? []).map((a) => a.member_id));
      const missing = (act ?? []).filter((m) => !voted.has(m.id));
      if (attError || actError) {
        result = unread(attError ?? actError);
      } else if (missing.length === 0) {
        result = "everyone voted";
        ok = true;
      } else {
        const names = missing.map((m) => m.full_name).join(", ");
        const r = await sendMessage(
          groupChatId,
          `👋 Reamintire — încă n-au răspuns la sondaj (${missing.length}): ${names}. Apăsați ✅/❌ pe sondajul de mai sus!`,
        );
        ok = r.ok;
        result = r.ok ? `reminded ${missing.length}` : (r.description ?? "send failed");
      }
    }
  } else if (cmd.action === "send_message") {
    // Custom admin message to the group. payload.html is pre-built and
    // pre-escaped by the gym-app (plain text escaped + tg://user mentions).
    const html = cmd.payload?.html?.trim();
    if (!html) {
      result = "empty message";
    } else {
      const r = await sendMessage(groupChatId, html, { parse_mode: "HTML" });
      ok = r.ok;
      result = r.ok ? "message sent" : (r.description ?? "send failed");
    }
  } else if (cmd.action === "send_summary") {
    const r = await morningSummary();
    ok = r.ok;
    result = r.ok ? "summary sent" : `failed: ${r.detail ?? "?"}`;
  } else if (cmd.action === "send_poll") {
    const day = askedDay(cmd);
    if (day < todayInTz()) {
      result = `sondajul cerut era pentru ${fmtDate(day)}, zi care a trecut; n-a plecat`;
    } else {
      slow = queuedPoll(cmd, day);
    }
  } else if (cmd.action === "cancel_session" || cmd.action === "reactivate_session") {
    slow = runQueuedNotice(cmd, realPorts());
  } else {
    result = "unsupported or missing data";
  }
  if (slow) {
    // A send still under way is not a failure: the row stays open until its
    // outcome is known, so the admin does not offer to send that poll again.
    const work = slow;
    const heard = await withinDeadline(WAIT_MS, () => work).catch((error) => {
      if (error?.name !== "TimeoutError") throw error;
      return null;
    });
    if (!heard) {
      void work
        .then((late) => finishCommand(supabase, cmd, claimed, late.ok, late.result, null, started))
        .catch((error) => botFailure("commands.finish_late", "bot", started, error));
      return;
    }
    ({ ok, result } = heard);
  }
  await finishCommand(supabase, cmd, claimed, ok, result, ref, started);
}

async function finishCommand(
  supabase: SupabaseClient, cmd: ActionRow, claimed: boolean,
  ok: boolean, result: string, ref: string | null, started: number,
): Promise<void> {
  const { error: saveError } = claimed
    ? await supabase.rpc("bot_finish_action", { p_action: cmd.id, p_ok: ok, p_result: result })
    : await supabase
      .from("bot_actions")
      .update({
        status: ok ? "done" : "failed",
        result,
        processed_at: new Date().toISOString(),
      })
      .eq("id", cmd.id);
  if (saveError) {
    botFailure("commands.finish", "supabase", started, saveError);
    unclosed.set(cmd.id, () => finishCommand(supabase, cmd, claimed, ok, result, ref, started));
    return;
  }
  unclosed.delete(cmd.id);
  if (cmd.action === 'kick_member') await reportKick(cmd, ok, result, kickReportPorts());

  // The result stays in the row (admin); the log and the alert carry a code.
  console.log(`[commands] ${cmd.action} #${cmd.id} → ${ok ? "done" : "failed"}`);
  if (!ok) {
    ref ??= failureRef(`commands.${cmd.action}`, "bot", started, null);
    await alertFailed(cmd.action, ref);
  }
}
