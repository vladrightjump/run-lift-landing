import { LOT_JURNAL } from "../anunt.ts";
import { json, logSends, rpc, sesiuneValida, type LogRow, type Mod } from "../baza.ts";
import { loadBadge } from "../mesaj.ts";
import { sendOne, urma, type Message } from "../trimitere.ts";

// ADMIN: trimitere în masă, protejat cu token de sesiune
export const admin: Mod = async (payload) => {
  if (!(await sesiuneValida(String(payload.token ?? "")))) return json(401, { error: "invalid_token" });

  const messages = Array.isArray(payload.messages) ? (payload.messages as Message[]) : [];
  if (messages.length === 0) return json(400, { error: "no_recipients" });

  // Metadate doar pentru jurnal — nu schimbă ce se trimite.
  const audienta = payload.audience === "asteptare" ? "asteptare" : "participanti";
  const editie = typeof payload.editie === "number" ? payload.editie : undefined;

  // Citit ÎNAINTEA zăvorului: o pană de rețea aici l-ar lăsa consumat fără niciun email plecat.
  const badge = await loadBadge();

  // Zăvor pe difuzările manuale: aceeași primitivă atomică folosită de
  // reminderul programat mai jos. Cheia o derivă clientul din ediție +
  // audiență + subiect (`src/features/admin/zones/evenimente/sendLock.ts`); fără cheie, comportamentul
  // rămâne cel dinainte, ca apelurile vechi să nu se rupă.
  const onceKeyAdmin = typeof payload.once_key === "string" ? payload.once_key : "";
  if (onceKeyAdmin) {
    const first = await rpc<boolean>("broadcast_once", { p_key: onceKeyAdmin });
    if (first !== true) {
      return json(200, { sent: 0, failed: 0, skipped: true, note: "already_sent" });
    }
  }

  let sent = 0;
  const errors: { to: string; status: number }[] = [];
  const logs: LogRow[] = [];
  for (const m of messages) {
    if (!m?.to || !m?.subject) continue;
    const r = await sendOne(m, badge);
    if (r.ok) sent++;
    else errors.push({ to: m.to, status: r.status });
    logs.push({
      email: m.to,
      subiect: m.subject,
      text_email: m.text,
      mod: "admin",
      audienta,
      ...urma(r),
      editie,
    });
    // Jurnalul se scrie pe parcurs, ca la `anunt`: dacă invocarea moare la
    // jumătatea listei, rămâne urma cui a primit și cui nu.
    if (logs.length >= LOT_JURNAL) await logSends(logs.splice(0));
  }
  await logSends(logs);
  return json(200, { sent, failed: errors.length, errors });
};
