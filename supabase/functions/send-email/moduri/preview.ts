import { json, rpc, sesiuneValida, type Mod } from "../baza.ts";
import { fillEventVars } from "../eventVars.ts";
import { fillVars, linkRenunt, linkuriDezabonare, loadBadge, loadConfig, loadTemplate, renderHtml } from "../mesaj.ts";

// PREVIEW: HTML-ul exact cum pleacă, randat și ÎNTORS, fără trimitere
//
// De ce aici și nu în client: `renderHtml` e deja funcția unică prin care trec
// toate cele patru moduri de trimitere. Expusă o dată, acoperă permanent
// fiecare șablon existent și viitor din `email_templates`. O a doua
// implementare în client ar diverge la primul `fillVars` schimbat — și ar
// diverge tăcut, fiindcă nimic n-ar compara cele două randări.
//
// Implicit se randează șablonul SALVAT. Cu `subiect` + `text` în cerere se
// randează CIORNA din editor: pe ecranul Șabloane, „Publică" e singura
// scriere, deci previzualizarea trebuie să vadă textul înainte să ajungă în
// DB — altfel un șablon salvat pleca la următorul email nevăzut. Ciorna nu
// ocolește nimic: cheia trebuie să existe, iar randarea e aceeași.
//
// Autentificare cu tokenul de sesiune al adminului, ca `mode: "admin"` — NU cu
// secretul de difuzare. Secretul există tocmai ca să nu ajungă în browser;
// apelantul aici e backoffice-ul, care are deja o sesiune verificată.
export const preview: Mod = async (payload) => {
  if (!(await sesiuneValida(String(payload.token ?? "")))) return json(401, { error: "invalid_token" });

  const cheie = String(payload.template ?? "");
  if (!cheie) return json(400, { error: "missing_template" });
  // O ciornă e ori întreagă, ori deloc: pe jumătate ar fi completată tăcut
  // din DB și ar arăta un email pe care nu-l scrie nimeni.
  const areCiorna = payload.subiect !== undefined || payload.text !== undefined;
  const ciornaValida =
    typeof payload.subiect === "string" && payload.subiect.trim() !== "" &&
    typeof payload.text === "string" && payload.text.trim() !== "" &&
    payload.subiect.length <= 1_000 && payload.text.length <= 50_000;
  if (areCiorna && !ciornaValida) return json(400, { error: "invalid_draft" });

  const salvat = await loadTemplate(cheie);
  // Un șablon inexistent NU cade pe textul de rezervă: previzualizarea ar
  // arăta atunci un email care nu există nicăieri, cu aerul că e cel real.
  if (!salvat?.text_email) return json(404, { error: "unknown_template" });
  // Ciorna trece prin aceeași completare a ediției ca `loadTemplate` — altfel
  // previzualizarea ar arăta `{data}` literal, iar emailul trimis data reală.
  const config = areCiorna ? await loadConfig() : null;
  const tpl = areCiorna
    ? {
      subiect: fillEventVars(String(payload.subiect), config),
      text_email: fillEventVars(String(payload.text), config),
    }
    : salvat;

  // Un destinatar REAL al ediției: variabilele se completează cu numele și
  // tokenurile lui, deci linkurile din previzualizare sunt cele adevărate.
  // Acolo se strică lucrurile — linkuri rupte, variabile necompletate — nu în
  // textul brut, care se vede oricum în câmpul de deasupra.
  const recipients =
    (await rpc<{ email: string; nume: string; token_unsub?: string; token_renunt?: string }[]>(
      "edition2_recipients",
      {}
    )) ?? [];
  const cerut = String(payload.email ?? "").trim().toLowerCase();
  const row = cerut
    ? recipients.find((r) => r.email.toLowerCase() === cerut)
    : recipients[0];
  // Două stări diferite, două coduri: lista poate fi goală, sau persoana
  // aleasă poate să nu mai fie destinatar (s-a dezabonat între timp —
  // selectul din backoffice listează participanții, care includ dezabonații,
  // iar `edition2_recipients` nu). Un singur cod ar face ecranul să afirme
  // ceva fals despre ediție și l-ar trimite pe operator să caute unde nu e.
  if (!row) return json(404, { error: cerut ? "recipient_not_eligible" : "no_recipient" });

  const badge = await loadBadge();
  /**
   * Șabloanele `confirmare` și `info` folosesc acolade DUBLE.
   *
   * Modul `info` le substituie cu `replaceAll("{{link}}", …)`; `fillVars`
   * lucrează pe acolade simple, deci aplicat peste ele ar lăsa `{{link}}`
   * literal și ar transforma `{{prenume}}` în `{Ana}`. Previzualizarea ar
   * raporta atunci un email rupt exact acolo unde linkul e critic — și
   * „reparația" evidentă (rescrierea în acolade simple) ar rupe pe bune
   * confirmarea, fiindcă fluxul real nu substituie acolade simple acolo.
   *
   * Tokenul de confirmare e per-cerere și nu există în afara fluxului lui,
   * deci în previzualizare linkul se arată cu o valoare-exemplu, marcată.
   */
  const acoladeDuble = cheie === "confirmare" || cheie === "info";
  const text = acoladeDuble
    ? tpl.text_email
        .replaceAll("{{nume}}", row.nume)
        .replaceAll("{{prenume}}", (row.nume || "atlet").split(/\s+/)[0])
        .replaceAll("{{email}}", row.email)
        .replaceAll("{{link}}", "https://parktraining.fit/confirmare?token=EXEMPLU")
    : fillVars(tpl.text_email, row.nume, row.email, "", linkRenunt(row.token_renunt));
  const unsubPage = linkuriDezabonare(row.token_unsub).pagina;

  // Fără `sendOne`, fără `logSends`: o previzualizare care ar lăsa urmă în
  // jurnalul de livrare ar strica exact instrumentul cu care se citește ce s-a
  // trimis cu adevărat.
  return json(200, {
    html: renderHtml(tpl.subiect, text, badge, unsubPage),
    subiect: tpl.subiect,
    pentru: { email: row.email, nume: row.nume },
    // Confirmarea că s-a randat ciorna, nu șablonul din DB. O funcție mai
    // veche n-o trimite, iar clientul refuză atunci să prezinte rezultatul
    // drept ciornă — funcția se deployează de mână, separat de site.
    ciorna: areCiorna,
  });
};
