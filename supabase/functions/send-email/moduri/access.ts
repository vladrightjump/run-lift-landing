import { json, logSends, secretValid, type Mod } from "../baza.ts";
import { loadBadge } from "../mesaj.ts";
import { sendOne, unul, urma } from "../trimitere.ts";

/** Textele fixe pentru modul `access`, pe acțiunea din `runlift.admin_accounts`. */
const ACCESS_MESSAGES: Record<string, { subject: string; text: string }> = {
  approve: { subject: "Ești în grupul Run + Lift", text: "Cererea ta a fost aprobată. Programul antrenamentelor din parc este acum în contul tău." },
  decline: { subject: "Cererea în grup nu a fost aprobată", text: "Organizatorii nu au aprobat acum cererea ta în grup. Poți trimite o cerere nouă din cont sau ne poți scrie pentru detalii." },
  revoke: { subject: "Accesul în grup a fost retras", text: "Apartenența la grup și programul din parc nu mai apar în contul tău. Scrie-ne dacă e o greșeală." },
  enable: { subject: "Programul online este activ", text: "Ai acces la programul online și la jurnalul personal. Îl găsești în cont, la Antrenamente online." },
  decline_online: { subject: "Cererea pentru programul online nu a fost aprobată", text: "Organizatorii nu au aprobat acum accesul la programul online. Poți cere din nou din cont." },
  disable: { subject: "Programul online a fost oprit", text: "Accesul la programul online s-a încheiat. Istoricul din jurnal rămâne salvat." },
  enable_events: { subject: "Evenimentele sînt din nou în contul tău", text: "Poți vedea din nou înscrierile la evenimente și te poți înscrie la ediția curentă." },
  disable_events: { subject: "Evenimentele nu mai apar în cont", text: "Organizatorii au oprit secțiunea de evenimente din contul tău. Scrie-ne dacă e o greșeală." },
};

// ACCESS: sportivul află că i s-a schimbat un drept din profil
//
// Declanșat de `runlift.notify_member_access()` prin pg_net, cu secretul de
// difuzare. Cererea alege doar unul dintre textele fixe de mai jos: chiar cu
// secretul, nu se poate trimite un text arbitrar.
export const access: Mod = async (payload, req) => {
  if (!(await secretValid(payload, req))) return json(401, { error: "invalid_secret" });
  const mesaj = ACCESS_MESSAGES[String(payload.action ?? "")];
  const catre = String(payload.email ?? "").trim();
  if (!mesaj || !catre.includes("@")) return json(400, { error: "invalid_access_message" });
  const prenume = String(payload.prenume ?? "").trim();
  const text = `${prenume ? `Salut, ${prenume}!` : "Salut!"}\n\n${mesaj.text}\n\nContul tău: https://parktraining.fit/cont`;
  const r = await sendOne({ to: catre, subject: mesaj.subject, text }, await loadBadge());
  await logSends([{ email: catre, nume: prenume, subiect: mesaj.subject, text_email: text, mod: "access",
    ...urma(r) }]);
  return json(200, unul(r));
};
