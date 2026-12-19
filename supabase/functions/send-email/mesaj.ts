// Ce scrie într-un email: șablonul din bază, variabilele și HTML-ul.

import { fillEventVars, type ConfigEveniment } from "./eventVars.ts";
import { rpc, SUPABASE_URL } from "./baza.ts";

type Template = { subiect: string; text_email: string };

const BADGE_FALLBACK = "Run + Lift";

// Configul publicat — sursa variabilelor de eveniment din șabloane
// ({data_cursei}, {locul}, …). `null` dacă RPC-ul pică; atunci variabilele rămân
// literale, nu inventăm o dată.
//
// Fără cache, deliberat: instanțele Edge supraviețuiesc între invocări, deci o
// valoare ținută la nivel de modul ar rămâne pe ediția de la pornirea instanței
// — exact vechitura pe care variabilele au venit s-o repare, doar mutată cu un
// strat mai jos. Un RPC în plus per email e prețul corect.
export async function loadConfig(): Promise<ConfigEveniment | null> {
  const c = await rpc<ConfigEveniment>("public_config", {});
  return c && typeof c === "object" && c.start && c.venue ? c : null;
}

// Citește un șablon (subiect + text) din `email_templates`, după cheie.
//
// Variabilele de EVENIMENT se rezolvă chiar aici, pe subiect și pe text, ca să
// nu poată fi uitate la vreun apel: șabloanele sunt partajate cu trimiterile din
// admin, unde le rezolvă clientul. Dacă aici n-ar fi rezolvate, un șablon scris
// cu {data_cursei} ar pleca automat cu textul literal — mai rău decât data
// veche pe care variabilele au venit s-o repare. Variabilele de PERSOANĂ rămân,
// le rezolvă `fillVars` la destinatar.
export async function loadTemplate(cheie: string): Promise<Template | null> {
  const rows = await rpc<Template[]>("template_lookup", { p_cheie: cheie });
  const t = rows && rows[0];
  if (!t?.text_email) return null;
  const config = await loadConfig();
  return {
    ...t,
    subiect: fillEventVars(t.subiect ?? "", config),
    text_email: fillEventVars(t.text_email, config),
  };
}

// Badge-ul din capul fiecărui email (ex. „Hyrox Trial · 8 august"), editabil din
// /admin ca șablon cu cheia `event_badge` (textul stă în câmpul „Text").
export async function loadBadge(): Promise<string> {
  const t = await loadTemplate("event_badge");
  return t?.text_email?.trim() || BADGE_FALLBACK;
}

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/**
 * Linkul prin care cineva își eliberează locul, pentru `{link_renunt}`.
 *
 * Duce la PAGINA de confirmare, nu la RPC-ul care eliberează locul. Scanerele de
 * linkuri ale providerilor deschid URL-urile din emailuri ca să le verifice; un
 * link care ar elibera locul la simpla deschidere l-ar fi dat mai departe fără
 * ca omul să fi atins ceva. Pagina cere un click explicit — același motiv pentru
 * care RFC 8058 cere POST la dezabonare.
 */
export const linkRenunt = (token?: string): string =>
  token ? `https://parktraining.fit/renunt?token=${token}` : "";

/**
 * Textul fără paragraful care poartă `{link_renunt}` — pentru destinatarii care
 * n-au un loc de eliberat (lista de așteptare).
 *
 * Cade PARAGRAFUL, nu doar variabila și nici doar rândul ei: în șabloanele reale
 * introducerea stă pe rândul de deasupra („eliberează-ți locul aici:"), iar
 * ștearsă singură variabila ar lăsa o frază care trimite spre nimic. Aceeași
 * unitate ca `renderHtml`, care oricum împarte textul pe `\n{2,}`.
 *
 * Oglindește `faraLinkRenunt` din `src/features/admin/zones/evenimente/emailAudience.ts` — duplicat pentru
 * că trimiterea manuală compune textele în client, cea automată aici.
 */
const faraLinkRenunt = (text: string): string =>
  text
    .split(/\n{2,}/)
    .filter((p) => !p.includes("{link_renunt}"))
    .join("\n\n");

// `linkRenunt` e per DESTINATAR (poartă tokenul lui), deci se rezolvă aici, nu
// în `fillEventVars`, care știe doar despre ediție.
export const fillVars = (
  text: string,
  nume: string,
  email: string,
  telefon = "",
  linkRenunt = ""
): string =>
  (linkRenunt ? text.replace(/\{link_renunt\}/g, linkRenunt) : faraLinkRenunt(text))
    .replace(/\{nume\}/g, nume)
    .replace(/\{prenume\}/g, (nume || "atlet").split(/\s+/)[0])
    .replace(/\{email\}/g, email)
    .replace(/\{telefon\}/g, telefon);

// Șablon HTML în stilistica Run + Lift (dark + lime), robust pentru email.
// `badge` vine din DB (event_badge) — nu e hardcodat pe ediție.
export function renderHtml(
  subject: string,
  textBody: string,
  badge: string,
  unsubscribeUrl?: string
): string {
  const paragraphs = esc(textBody)
    .split(/\n{2,}/)
    .map((p) => p.replace(/\n/g, "<br>"))
    .map(
      (p) =>
        `<p style="margin:0 0 16px;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.6;color:#C9CCBE;">${p}</p>`
    )
    .join("");

  return `<!doctype html><html lang="ro"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(
    subject
  )}</title></head>
<body style="margin:0;padding:0;background:#0d0f0b;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#0d0f0b;padding:28px 12px;">
    <tr><td align="center">
      <table role="presentation" width="560" cellpadding="0" cellspacing="0" style="width:560px;max-width:100%;background:#16180F;border:1px solid #2A2E25;">
        <tr><td style="padding:22px 28px;border-bottom:1px solid #2A2E25;">
          <table role="presentation" cellpadding="0" cellspacing="0"><tr>
            <td style="background:#C9F24B;width:34px;height:34px;text-align:center;vertical-align:middle;font-family:Arial Black,Arial,sans-serif;font-weight:bold;font-size:15px;color:#121410;">RL</td>
            <td style="padding-left:12px;font-family:Arial Black,Arial,sans-serif;font-weight:bold;font-size:18px;letter-spacing:1px;color:#F1EFE6;text-transform:uppercase;">Run + Lift</td>
          </tr></table>
        </td></tr>
        <tr><td style="padding:12px 28px 4px;">
          <span style="display:inline-block;font-family:Arial,Helvetica,sans-serif;font-size:11px;font-weight:bold;letter-spacing:2px;text-transform:uppercase;color:#121410;background:#C9F24B;padding:5px 10px;">${esc(
            badge
          )}</span>
        </td></tr>
        <tr><td style="padding:16px 28px 8px;">
          <h1 style="margin:0 0 14px;font-family:Arial Black,Arial,sans-serif;font-size:22px;line-height:1.2;color:#F1EFE6;text-transform:uppercase;">${esc(
            subject
          )}</h1>
          ${paragraphs}
        </td></tr>
        <tr><td style="padding:16px 28px 24px;border-top:1px solid #2A2E25;">
          <p style="margin:0;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:1.6;color:#9BA08F;">
            <strong style="color:#C9CCBE;">Run + Lift · 2026</strong><br>
            Organizatori: Vladislav Filip · +373 69 509 949 · @vladfillip<br>
            Roma Morari · +373 69 819 404 · @morarroma
          </p>
          ${
            unsubscribeUrl
              ? `<p style="margin:12px 0 0;font-family:Arial,Helvetica,sans-serif;font-size:11px;line-height:1.5;color:#6E7363;">Nu mai vrei aceste emailuri? <a href="${esc(
                  unsubscribeUrl
                )}" style="color:#9BA08F;text-decoration:underline;">Dezabonează-te</a>.</p>`
              : ''
          }
        </td></tr>
      </table>
    </td></tr>
  </table>
</body></html>`;
}

/**
 * Cele două linkuri de dezabonare ale unui destinatar: pagina brandată, pentru
 * om, și endpointul care onorează POST-ul one-click (RFC 8058), pentru antet.
 */
export const linkuriDezabonare = (token?: string): { pagina?: string; api?: string } =>
  token
    ? {
        pagina: `https://parktraining.fit/unsubscribe?token=${token}`,
        api: `${SUPABASE_URL}/functions/v1/unsubscribe?token=${token}`,
      }
    : {};
