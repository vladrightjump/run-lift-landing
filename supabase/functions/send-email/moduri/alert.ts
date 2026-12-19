import { json, logSends, rpc, secretValid, type Mod } from "../baza.ts";
import { loadBadge } from "../mesaj.ts";
import { sendOne, unul, urma } from "../trimitere.ts";

// ALERT: o anomalie de flux, către operator
//
// Declanșat de `runlift.escaladeaza()` prin `pg_net`, niciodată din browser:
// garda de unicitate, pragul și adresa destinatarului stau toate în SQL, unde
// se produce anomalia. Modul ăsta doar duce mesajul mai departe.
//
// Protejat cu secretul de difuzare, ca `broadcast` — un endpoint care trimite
// email către o adresă citită din config, apelabil de oricine, ar fi un releu
// de spam cu o singură țintă.
export const alerta: Mod = async (payload, req) => {
  if (!(await secretValid(payload, req))) return json(401, { error: "invalid_secret" });

  const catre = await rpc<string>("operator_email", {});
  if (!catre) return json(200, { sent: 0, skipped: true, note: "no_operator_email" });

  const subject = String(payload.subject ?? "Anomalie Run + Lift");
  const text = String(payload.text ?? "");
  const editie = typeof payload.editie === "number" ? payload.editie : undefined;

  const badge = await loadBadge();
  const r = await sendOne({ to: catre, subject, text }, badge);
  // Jurnalizat ca orice altă trimitere: „ce alerte au plecat" e o întrebare pe
  // care operatorul o va pune exact din ecranul de livrare. `mod: alert` nu
  // intră în fișa de acoperire — aceea numără comunicările DATORATE
  // participanților, iar o alertă nu e una.
  await logSends([
    {
      email: catre,
      subiect: subject,
      text_email: text,
      mod: "alert",
      ...urma(r),
      editie,
    },
  ]);
  return json(200, unul(r));
};
