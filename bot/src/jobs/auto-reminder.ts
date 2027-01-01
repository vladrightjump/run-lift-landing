import { botFailure, failureRef } from "../lib/log.js";
import { reminderDue } from "../lib/schedule.js";
import { createAdminClient } from "../lib/supabase.js";
import { sendMessage } from "../lib/telegram.js";
import { todayInTz } from "../lib/tz.js";

// Automatic group nudge ~2h before training (on the training day): if
// confirmations are below the threshold, post who hasn't answered yet.
// No-ops when there's no scheduled session today or enough people confirmed.
// After a failed read it sends nothing and answers `unread`.
// The scheduler passes `due`: its minute and the trainings already reminded. The
// day may have moved since the tick read it, so this read decides whether it is
// due now, and only then is the training marked.
export async function autoReminder(
  threshold: number,
  day: string = todayInTz(),
  due?: { hhmm: string; reminded: Set<string> },
): Promise<{ ok: boolean; unread?: boolean; detail?: string }> {
  const groupChatId = process.env.TELEGRAM_GROUP_CHAT_ID;
  if (!groupChatId) return { ok: false, detail: "config" };

  const supabase = createAdminClient();
  const started = performance.now();
  const unread = (error: unknown) => {
    const ref = failureRef("reminder.read", "supabase", started, error, { sessionDate: day });
    return { ok: false, unread: true, detail: `citirea bazei a eșuat (cod ${ref})` };
  };
  const read = await readDay(day);
  if (read.error) return unread(read.error);
  const sess = read.session;
  if (!sess || sess.status !== "scheduled") {
    return { ok: true, detail: "no session today" };
  }
  if (due && !reminderDue(sess, due.hhmm, due.reminded)) return { ok: true, detail: "not due" };

  const [{ data: att, error: attError }, { data: act, error: actError }] = await Promise.all([
    supabase
      .from("attendance")
      .select("member_id, response")
      .eq("session_id", sess.id),
    supabase.from("telegram_training_members").select("id, full_name").eq("status", "active"),
  ]);
  if (attError || actError) return unread(attError ?? actError);
  due?.reminded.add(sess.id);
  const rows = att ?? [];
  const yes = rows.filter((a) => a.response === "yes").length;
  if (yes >= threshold) return { ok: true, detail: `enough (${yes})` };

  const voted = new Set(rows.map((a) => a.member_id));
  const missing = (act ?? []).filter((m) => !voted.has(m.id));
  const start = sess.startsAt.slice(0, 5);
  const names = missing.map((m) => m.full_name).join(", ");
  const tail = missing.length
    ? ` Încă n-au răspuns: ${names}.`
    : "";

  const r = await sendMessage(
    groupChatId,
    `⏰ Antrenamentul e azi la ${start} — doar ${yes} confirmați până acum.${tail} Apăsați ✅/❌ pe sondaj!`,
  );
  if (!r.ok) return { ok: false, detail: r.description ?? "telegram" };
  console.log(`[auto-reminder] sent (yes=${yes}, missing=${missing.length})`);
  return { ok: true, detail: `sent (${yes}/${threshold})` };
}

export interface TodaySession {
  id: string;
  startsAt: string;
  status: string;
}

// What was last read for a day. By when the read began, so an older one that
// answers late does not bring back what was changed meanwhile.
let lastToday: { order: number; day: string; session: TodaySession | null } | null = null;
let todayReads = 0;

async function readDay(day: string) {
  const order = ++todayReads;
  const { data, error } = await createAdminClient()
    .from("training_sessions")
    .select("id, starts_at, status")
    .eq("session_date", day)
    .maybeSingle();
  if (error) return { order, error, session: null };
  const session: TodaySession | null = data
    ? { id: data.id as string, startsAt: String(data.starts_at), status: String(data.status) }
    : null;
  if (!lastToday || order > lastToday.order) lastToday = { order, day, session };
  return { order, error: null, session };
}

// The tick's reads of today that are failing now, one after another.
let failing: { since: number; last: number } | null = null;
// Ticks that did not run in between (scheduler switched off) end the run.
const SAME_RUN_MS = 3 * 60_000;

// Today's training, for the scheduler's reminder and summary checks (KTD12).
// A failed read is not "no training": `session` is what was last read for that
// day, or undefined when nothing was. `unreadMinutes` says for how long the reads
// have been failing, by the minutes of the ticks (`at`).
export async function todaysSession(
  day: string = todayInTz(),
  at: number = Date.now(),
): Promise<{ session: TodaySession | null | undefined; unreadMinutes: number }> {
  const started = performance.now();
  const read = await readDay(day);
  if (!read.error) {
    failing = null;
    return { session: read.session, unreadMinutes: 0 };
  }
  botFailure("schedule.today_session", "supabase", started, read.error, "failed", { sessionDate: day });
  let unreadMinutes = 0;
  // A read that began before one that worked does not start a run.
  if (!lastToday || read.order > lastToday.order) {
    if (!failing || at - failing.last > SAME_RUN_MS) failing = { since: at, last: at };
    failing.last = at;
    unreadMinutes = Math.floor(at / 60_000) - Math.floor(failing.since / 60_000);
  }
  return { session: lastToday?.day === day ? lastToday.session : undefined, unreadMinutes };
}
