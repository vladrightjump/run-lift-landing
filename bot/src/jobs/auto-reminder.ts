import { knownSession, readDay } from "../lib/last-read.js";
import { failureRef } from "../lib/log.js";
import { reminderDue } from "../lib/schedule.js";
import { createAdminClient } from "../lib/supabase.js";
import { sendMessage } from "../lib/telegram.js";
import { todayInTz } from "../lib/tz.js";

// Automatic group nudge ~2h before training (on the training day): if
// confirmations are below the threshold, post who hasn't answered yet.
// No-ops when there's no scheduled session today or enough people confirmed.
// `notSent`: a failed read or Telegram's refusal kept it from the group, and the
// organizers should hear it.
// The scheduler passes `due`: its minute and the trainings already reminded. The
// day may have moved since the tick read it, so this read decides whether it is
// due now, and only then is the training marked.
export async function autoReminder(
  threshold: number,
  day: string = todayInTz(),
  due?: { hhmm: string; reminded: Set<string> },
): Promise<{ ok: boolean; notSent?: boolean; detail?: string }> {
  const groupChatId = process.env.TELEGRAM_GROUP_CHAT_ID;
  if (!groupChatId) return { ok: false, detail: "config" };

  const supabase = createAdminClient();
  const started = performance.now();
  const unread = (error: unknown) => {
    const ref = failureRef("reminder.read", "supabase", started, error, { sessionDate: day });
    // Another run may have sent it while this read was out: then nothing is missing.
    const known = knownSession(day);
    return { ok: false, notSent: !(known && due?.reminded.has(known.id)), detail: `citirea bazei a eșuat (cod ${ref})` };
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
  // Checked and marked in one go, no await in between: an overlapping run may have
  // sent it meanwhile, and a newer read may have moved or cancelled the training.
  const known = knownSession(day);
  const newest = known === undefined ? sess : known;
  if (newest?.id !== sess.id || newest.status !== "scheduled") return { ok: true, detail: "no session today" };
  if (due && !reminderDue(newest, due.hhmm, due.reminded)) return { ok: true, detail: "not due" };
  due?.reminded.add(sess.id);
  const rows = att ?? [];
  const yes = rows.filter((a) => a.response === "yes").length;
  if (yes >= threshold) return { ok: true, detail: `enough (${yes})` };

  const voted = new Set(rows.map((a) => a.member_id));
  const missing = (act ?? []).filter((m) => !voted.has(m.id));
  const start = newest.startsAt.slice(0, 5);
  const names = missing.map((m) => m.full_name).join(", ");
  const tail = missing.length
    ? ` Încă n-au răspuns: ${names}.`
    : "";

  const r = await sendMessage(
    groupChatId,
    `⏰ Antrenamentul e azi la ${start} — doar ${yes} confirmați până acum.${tail} Apăsați ✅/❌ pe sondaj!`,
  );
  if (!r.ok) {
    const ref = failureRef("reminder.send", "telegram", started, r, { sessionDate: day });
    // After a 5xx it may have gone out, so nobody is told that it didn't.
    if ((r.error_code ?? 500) >= 500) return { ok: false, detail: r.description ?? "telegram" };
    return { ok: false, notSent: true, detail: `Telegram l-a refuzat (cod ${ref}); nu se mai trimite singur` };
  }
  console.log(`[auto-reminder] sent (yes=${yes}, missing=${missing.length})`);
  return { ok: true, detail: `sent (${yes}/${threshold})` };
}
