import { failureRef } from "../lib/log.js";
import { createAdminClient } from "../lib/supabase.js";
import { sendMessage } from "../lib/telegram.js";
import { todayInTz } from "../lib/tz.js";
import { fmtDate } from "../lib/format.js";
import { organizerIds } from "../lib/organizers.js";
import { summaryKeyboard } from "../control.js";

interface AttendanceRow {
  member_id: string;
  response: "yes" | "no";
  is_first_training: boolean;
  member: { full_name: string } | null;
}

// DMs each admin a summary of today's session: who's coming (🆓 = first
// training), who declined, and which active members haven't answered. The
// scheduler names the day, so a late run keeps the one it was due on.
export async function morningSummary(today: string = todayInTz()): Promise<{ ok: boolean; detail?: string }> {
  const adminIds = organizerIds();
  if (adminIds.length === 0) {
    console.error("[morning-summary] Missing TELEGRAM_ADMIN_CHAT_IDS");
    return { ok: false, detail: "config" };
  }

  const supabase = createAdminClient();
  const started = performance.now();
  // A summary built on a failed read would say there is no training, or that
  // nobody is coming: the caller tells the organizers it couldn't be read.
  const unread = (error: unknown) => {
    const ref = failureRef("summary.read", "supabase", started, error, { sessionDate: today });
    return { ok: false, detail: `citirea bazei a eșuat (cod ${ref})` };
  };
  const { data: session, error: sessionError } = await supabase
    .from("training_sessions")
    .select("id, session_date, starts_at, location, status")
    .eq("session_date", today)
    .maybeSingle();
  if (sessionError) return unread(sessionError);

  let message: string;

  if (!session) {
    message = `📋 ${fmtDate(today)} — niciun antrenament programat azi.`;
  } else {
    const [{ data: attData, error: attError }, { data: activeData, error: activeError }] = await Promise.all([
      supabase
        .from("attendance")
        .select("member_id, response, is_first_training, member:members(full_name)")
        .eq("session_id", session.id),
      supabase.from("telegram_training_members").select("id, full_name").eq("status", "active"),
    ]);
    if (attError || activeError) return unread(attError ?? activeError);

    const attendance = (attData ?? []) as unknown as AttendanceRow[];
    const activeMembers = (activeData ?? []) as { id: string; full_name: string }[];

    const yes = attendance.filter((a) => a.response === "yes");
    const no = attendance.filter((a) => a.response === "no");
    const respondedIds = new Set(attendance.map((a) => a.member_id));
    const noResponse = activeMembers.filter((m) => !respondedIds.has(m.id));

    const nameOf = (a: AttendanceRow) => a.member?.full_name ?? "necunoscut";

    const lines: string[] = [];
    const startTime = (session.starts_at as string).slice(0, 5);
    lines.push(`📋 Prezențe — ${fmtDate(today)} (${startTime}, ${session.location})`);
    if (session.status === "cancelled") lines.push("🚫 Antrenamentul de azi e ANULAT.");
    lines.push("");

    lines.push(`✅ Vin (${yes.length}):`);
    if (yes.length) {
      for (const a of yes) {
        lines.push(`• ${nameOf(a)}${a.is_first_training ? " 🆓" : ""}`);
      }
    } else {
      lines.push("• —");
    }
    lines.push("");

    lines.push(`❌ Nu vin (${no.length}):`);
    if (no.length) {
      for (const a of no) lines.push(`• ${nameOf(a)}`);
    } else {
      lines.push("• —");
    }
    lines.push("");

    lines.push(`❔ Fără răspuns (${noResponse.length}):`);
    if (noResponse.length) {
      for (const m of noResponse) lines.push(`• ${m.full_name}`);
    } else {
      lines.push("• —");
    }

    message = lines.join("\n");
  }

  // The day's actions under the summary (R6): a rain cancel is one tap here.
  const kb = summaryKeyboard(
    session ? { session_date: session.session_date as string, status: session.status as string } : null,
  );
  const results = await Promise.all(
    adminIds.map((chatId) =>
      sendMessage(chatId, message, kb.length ? { reply_markup: { inline_keyboard: kb } } : undefined),
    ),
  );
  const failed = results.filter((r) => !r.ok).length;
  if (failed) console.error(`[morning-summary] ${failed} DM(s) failed`);

  console.log(
    `[morning-summary] sent ${adminIds.length - failed}/${adminIds.length} DM(s) for ${today}`,
  );
  return { ok: true, detail: `sent ${adminIds.length - failed}/${adminIds.length}` };
}
