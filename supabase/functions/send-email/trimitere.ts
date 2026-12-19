// Singurul loc din care pleacă un email spre Resend.

import { RESEND_API_KEY } from "./baza.ts";
import { renderHtml } from "./mesaj.ts";

/** Cât așteptăm un singur email la Resend înainte să-l socotim eșuat. */
const RESEND_TIMEOUT_MS = 15_000;
const MAIL_FROM = Deno.env.get("MAIL_FROM") ?? "Run + Lift <noreply@parktraining.fit>";

export type Message = { to: string; subject: string; text: string };
export type Rezultat = { ok: boolean; status: number; body: string };

export async function sendOne(
  m: Message,
  badge: string,
  unsubPageUrl?: string,
  unsubApiUrl?: string
): Promise<Rezultat> {
  // Nu aruncă niciodată: o pană de rețea sau un Resend blocat devine un eșec al
  // ACESTUI destinatar (status 0), jurnalizat, iar lista merge mai departe. O
  // excepție aici oprea toată trimiterea după ce zăvorul `once_key` era deja
  // consumat și înainte ca jurnalul să fie scris (auditul din 19 dec 2026, M1).
  let res: Response;
  try {
    res = await fetch("https://api.resend.com/emails", {
      signal: AbortSignal.timeout(RESEND_TIMEOUT_MS),
      method: "POST",
      headers: { Authorization: `Bearer ${RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: MAIL_FROM,
        to: m.to,
        subject: m.subject,
        text: unsubPageUrl ? `${m.text}\n\n—\nDezabonare: ${unsubPageUrl}` : m.text,
        html: renderHtml(m.subject, m.text, badge, unsubPageUrl),
        // List-Unsubscribe pointează spre endpoint-ul care ONORează POST-ul one-click (RFC 8058):
        // funcția Edge `unsubscribe`. Linkul vizibil din email rămâne pagina brandată.
        ...(unsubApiUrl
          ? { headers: { "List-Unsubscribe": `<${unsubApiUrl}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } }
          : {}),
      }),
    });
  } catch (err) {
    return { ok: false, status: 0, body: err instanceof Error ? err.message : String(err) };
  }
  return { ok: res.ok, status: res.status, body: await res.text().catch(() => "") };
}

/** Ce se scrie în jurnal despre o încercare. */
export const urma = (r: Rezultat) => ({
  ok: r.ok,
  provider_status: r.status,
  eroare: r.ok ? undefined : r.body,
});

/** Numărătoarea din răspuns, pentru modurile care scriu unui singur om. */
export const unul = (r: Rezultat) => ({ sent: r.ok ? 1 : 0, failed: r.ok ? 0 : 1 });
