import { json, logSends, rpc, type Mod } from "../baza.ts";
import { loadBadge, loadTemplate } from "../mesaj.ts";
import { sendOne, unul, urma } from "../trimitere.ts";

// INFO: email de confirmare (double opt-in), ambele formulare
// Șablonul `confirmare` e editabil din backoffice; {{link}} se înlocuiește
// cu URL-ul unic de confirmare, construit din token-ul rândului.
export const info: Mod = async (payload) => {
  const email = String(payload.email ?? "").trim();
  if (!email) return json(400, { error: "missing_email" });

  const rows = await rpc<
    {
      email: string;
      nume: string;
      prenume: string;
      token_confirmare: string;
      email_trimis_la: string | null;
    }[]
  >("info_lookup", { p_email: email });
  const row = rows && rows[0];
  if (!row?.email) return json(200, { sent: 0, skipped: true });

  // Cooldown anti-spam: max un email de confirmare la 10 minute per adresă.
  const COOLDOWN_MS = 10 * 60 * 1000;
  if (row.email_trimis_la && Date.now() - Date.parse(row.email_trimis_la) < COOLDOWN_MS) {
    return json(200, { sent: 0, skipped: true, note: "cooldown" });
  }

  const tpl = await loadTemplate("confirmare");
  if (!tpl?.subiect) return json(200, { sent: 0, skipped: true, note: "no_template" });

  const link = `https://parktraining.fit/confirmare?token=${row.token_confirmare}`;
  const text = tpl.text_email
    .replaceAll("{{nume}}", row.nume ?? "")
    .replaceAll("{{prenume}}", row.prenume ?? "")
    .replaceAll("{{email}}", row.email)
    .replaceAll("{{link}}", link);

  const badge = await loadBadge();
  const r = await sendOne({ to: row.email, subject: tpl.subiect, text }, badge);
  await logSends([
    {
      email: row.email,
      nume: `${row.prenume ?? ""} ${row.nume ?? ""}`.trim(),
      subiect: tpl.subiect,
      text_email: text,
      mod: "info",
      audienta: "asteptare",
      ...urma(r),
    },
  ]);
  if (r.ok) await rpc("mark_confirmation_sent", { p_email: row.email });
  // Statusul de la provider face eșecurile diagnosticabile din exterior.
  return json(200, {
    ...unul(r),
    ...(r.ok ? {} : { providerStatus: r.status }),
  });
};
