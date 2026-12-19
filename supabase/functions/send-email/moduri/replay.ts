import { rejoacaAnunt } from "../anunt.ts";
import { json, logSends, rpc, sesiuneValida, type Mod } from "../baza.ts";
import { fillVars, linkRenunt, linkuriDezabonare, loadBadge, loadTemplate } from "../mesaj.ts";
import { sendOne, unul, urma } from "../trimitere.ts";
import { depsAnunt } from "./anunt.ts";

// REPLAY: rejucarea unei trimiteri eșuate, prin fluxul ei
//
// Diferența față de retrimiterea prin modul `admin` — singura posibilă până
// acum — e că NU se reia textul din jurnal. Mesajul se reconstruiește din
// șablon și din starea de ACUM a destinatarului, deci:
//   • linkul de dezabonare se readaugă (modul `admin` nu-l pune deloc);
//   • `{link_renunt}` se completează cu tokenul curent, iar paragraful cade
//     pentru cine n-are un loc de eliberat, ca la difuzarea originală;
//   • cine s-a dezabonat între timp nu mai e destinatar.
//
// Cele patru motive scrise în `AdminDeliveryTab.tsx:87-99` rămân valide; asta
// nu le contrazice, le respectă pe altă cale. `info` rămâne exclus — pentru el
// rejucarea ar fi o CERERE nouă, nu o reparație — iar refuzul vine cu motiv,
// decis o singură dată, în `admin_replay_lookup`.
export const replay: Mod = async (payload) => {
  const token = String(payload.token ?? "");
  if (!(await sesiuneValida(token))) return json(401, { error: "invalid_token" });

  const logId = String(payload.log_id ?? "");
  if (!logId) return json(400, { error: "missing_log_id" });

  const found = await rpc<
    {
      ok: boolean;
      motiv: string | null;
      mod: string;
      sablon: string;
      audienta: string;
      email: string;
      nume: string;
      token_renunt?: string;
      token_unsub?: string;
      editie: number;
    }[]
  >("admin_replay_lookup", { p_token: token, p_log_id: logId });
  const plan = found && found[0];
  if (!plan) return json(500, { error: "lookup_failed" });

  // Un anunț NU se reconstruiește din șablon — vezi `rejoacaAnunt`.
  if (!plan.ok && plan.mod === "anunt") {
    const r = await rejoacaAnunt(token, logId, depsAnunt);
    return json(r.status, r.body);
  }

  if (!plan.ok) return json(409, { error: "not_replayable", motiv: plan.motiv });

  const tpl = await loadTemplate(plan.sablon);
  if (!tpl?.text_email) return json(404, { error: "unknown_template" });

  const badge = await loadBadge();
  const text = fillVars(tpl.text_email, plan.nume, plan.email, "", linkRenunt(plan.token_renunt));
  // Difuzările poartă linkul de dezabonare; cele automate (confirmare,
  // promovare) nu — sunt tranzacționale. Aceeași regulă ca la trimiterea
  // originală, nu o alegere nouă făcută aici.
  const dezabonare = linkuriDezabonare(plan.mod === "broadcast" ? plan.token_unsub : undefined);

  const r = await sendOne(
    { to: plan.email, subject: tpl.subiect, text },
    badge,
    dezabonare.pagina,
    dezabonare.api
  );
  // Se jurnalizează cu modul ORIGINAL, nu cu „replay": fișa de acoperire
  // răspunde la „cui îi lipsește confirmarea", iar un mod nou ar scoate
  // reparația din coloana pe care tocmai a reparat-o.
  await logSends([
    {
      email: plan.email,
      nume: plan.nume,
      subiect: tpl.subiect,
      text_email: text,
      mod: plan.mod,
      audienta: plan.audienta,
      sablon: plan.sablon,
      ...urma(r),
      editie: plan.editie,
    },
  ]);
  return json(200, { ...unul(r), mod: plan.mod });
};
