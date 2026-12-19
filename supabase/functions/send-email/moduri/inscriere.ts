import { escaladeaza, json, logSends, rpc, type Mod } from "../baza.ts";
import { fillVars, linkRenunt, loadBadge, loadTemplate } from "../mesaj.ts";
import { sendOne, unul, urma, type Rezultat } from "../trimitere.ts";

type Inscris = { email: string; nume: string; token_renunt?: string };

type Flux = {
  mod: string;
  sablon: string;
  /** Plasa generică, fără dată: doar dacă șablonul din DB lipsește. */
  rezerva: { subiect: string; text: string };
  /** Ce află operatorul când emailul nu pleacă. */
  esec: { tip: string; subiect: string; detaliu: (om: Inscris, motiv: string) => string };
};

const motivul = (r: Rezultat): string => r.body || `HTTP ${r.status}`;

/**
 * Emailul către cineva care tocmai a primit un loc, la înscriere sau de pe
 * lista de așteptare. `id` e înscrierea recentă.
 *
 * Linkul de renunțare merge la amândoi: cine a urcat de pe listă poate, la
 * rândul lui, să nu mai poată veni, iar fără link locul lui s-ar bloca exact
 * cum se bloca al celui pe care l-a înlocuit.
 */
const catreInscris = (flux: Flux): Mod => async (payload) => {
  const id = String(payload.id ?? "");
  if (!id) return json(400, { error: "missing_id" });
  const rows = await rpc<Inscris[]>("confirm_lookup", { p_id: id });
  const row = rows && rows[0];
  if (!row?.email) return json(200, { sent: 0, skipped: true });

  const tpl = await loadTemplate(flux.sablon);
  const subject = tpl?.subiect || flux.rezerva.subiect;
  const badge = await loadBadge();
  const text = fillVars(
    tpl?.text_email || flux.rezerva.text,
    row.nume,
    row.email,
    "",
    linkRenunt(row.token_renunt)
  );
  const r = await sendOne({ to: row.email, subject, text }, badge);
  await logSends([
    {
      email: row.email,
      nume: row.nume,
      subiect: subject,
      text_email: text,
      mod: flux.mod,
      audienta: "participanti",
      sablon: flux.sablon,
      ...urma(r),
    },
  ]);
  if (!r.ok) {
    await escaladeaza(
      flux.esec.tip,
      row.email.toLowerCase(),
      flux.esec.subiect,
      flux.esec.detaliu(row, motivul(r))
    );
  }
  return json(200, unul(r));
};

// CONFIRM: confirmare automată pentru o înscriere recentă
// Subiectul + textul vin din șablonul `bulk_participant_confirmare` (DB).
//
// Confirmarea e „fire-and-forget" din client (`useRegistration.ts:206-207`): un
// eșec e altfel invizibil pentru toată lumea. Persoana s-a înscris și nu
// primește nimic — cea mai proastă combinație posibilă.
export const confirm = catreInscris({
  mod: "confirm",
  sablon: "bulk_participant_confirmare",
  rezerva: {
    subiect: "Confirmare înscriere — Run + Lift",
    text:
      `Salut, {prenume}!\n\n` +
      `Înscrierea ta la Run + Lift este confirmată. Îți trimitem detaliile în curând.\n\n` +
      `Echipa Run + Lift`,
  },
  esec: {
    tip: "confirmare_esuata",
    subiect: "Confirmarea de înscriere nu a plecat",
    detaliu: (om, motiv) =>
      `Confirmarea către ${om.nume} (${om.email}) a eșuat: ${motiv}. ` +
      `Persoana e înscrisă, dar nu știe. Repar-o din /admin → Livrare, „Rejoacă prin fluxul lui".`,
  },
});

// PROMOTED: cineva a fost promovat automat de pe lista de așteptare
// Declanșat de triggerul DB `auto_promote_from_waitlist` (via pg_net) când se
// eliberează un loc. `id` e înscrierea nou-creată (recentă, ca la `confirm`).
// Subiectul + textul vin din șablonul `bulk_waitlist_promovare` (editabil din /admin).
export const promoted = catreInscris({
  mod: "promoted",
  sablon: "bulk_waitlist_promovare",
  rezerva: {
    subiect: "Ai loc confirmat — Run + Lift",
    text:
      `Salut, {prenume}!\n\n` +
      `S-a eliberat un loc și ai fost mutat de pe lista de așteptare pe lista de participanți. ` +
      `Locul tău la Run + Lift este acum confirmat!\n\n` +
      `Îți trimitem detaliile în curând. Echipa Run + Lift`,
  },
  esec: {
    tip: "promovare_esuata",
    subiect: "Emailul de promovare nu a plecat",
    detaliu: (om, motiv) =>
      `${om.nume} (${om.email}) a urcat de pe lista de așteptare, dar emailul care i-o ` +
      `spune a eșuat: ${motiv}. Are loc și nu știe.`,
  },
});
