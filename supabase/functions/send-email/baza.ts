// Mediul, accesul la baza de date, jurnalul de livrare și cele două feluri de
// autorizare. Tot ce folosesc modurile fără să țină de textul unui email.

export const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
// Cheia pentru apelurile RPC server-side. `log_emails` (jurnalul de livrare) e
// grant-uita DOAR pentru service_role. Pe proiectele cu chei noi
// (sb_publishable/sb_secret), env-ul legacy SUPABASE_SERVICE_ROLE_KEY poate
// lipsi -> functia cadea pe cheia anon si logarea esua tacut. RUNLIFT_SERVICE_KEY
// (secret manual = sb_secret_...) are prioritate; restul raman fallback compatibil.
const SERVICE_KEY =
  Deno.env.get("RUNLIFT_SERVICE_KEY") ??
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ??
  Deno.env.get("SUPABASE_ANON_KEY")!;
export const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY") ?? "";
// Tabelele/funcțiile Run + Lift stau în schema `runlift` a proiectului ironworks-gym.
const DB_SCHEMA = Deno.env.get("DB_SCHEMA") ?? "runlift";

// Adresa veche rămâne permisă pentru paginile deschise înainte de mutare.
const ORIGINI = ["https://runlift.md", "https://parktraining.fit"];

export const origineaPentru = (req: Request): string => {
  const origin = req.headers.get("origin") ?? "";
  return ORIGINI.includes(origin) ? origin : ORIGINI[0];
};

export const CORS = {
  // Doar site-ul propriu poate apela din browser. Apelurile server-side
  // (curl, cron) nu trec prin CORS, deci broadcast-ul manual merge în continuare.
  "Access-Control-Allow-Origin": ORIGINI[0],
  Vary: "Origin",
  "Access-Control-Allow-Headers": "authorization, content-type, apikey, x-broadcast-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

export const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, "Content-Type": "application/json" },
  });

// Un rând din jurnalul de livrare (`runlift.email_log`). Scriem CÂTE UNUL pentru
// fiecare adresă la care am încercat să trimitem, ca adminul să vadă în /admin →
// „Livrare" cine a primit, cine nu și ce a răspuns providerul.
export type LogRow = {
  email: string;
  nume?: string;
  subiect: string;
  text_email: string;
  mod: string;
  audienta?: string;
  /**
   * Cheia din `email_templates` cu care s-a randat mesajul.
   *
   * Fără ea, rejucarea unui `broadcast` ar trebui să ghicească șablonul din
   * audiență — iar orarul de remindere are DOUĂ șabloane pentru aceeași
   * audiență. Ghicitul ar retrimite tăcut alt text decât cel eșuat.
   */
  sablon?: string;
  ok: boolean;
  provider_status?: number;
  eroare?: string;
  editie?: number;
};

export async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<T | null> {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers: {
      apikey: SERVICE_KEY,
      Authorization: `Bearer ${SERVICE_KEY}`,
      "Content-Type": "application/json",
      "Content-Profile": DB_SCHEMA,
    },
    body: JSON.stringify(args),
  });
  if (!res.ok) return null;
  return (await res.json().catch(() => null)) as T | null;
}

// Scrie jurnalul de livrare. Best-effort: dacă RPC-ul pică, trimiterea rămâne
// validă — pierdem doar urma, nu emailul.
export async function logSends(rows: LogRow[]): Promise<void> {
  if (rows.length === 0) return;
  try {
    await rpc("log_emails", { p_rows: rows });
  } catch {
    // fără jurnal, dar fără să stricăm răspunsul
  }
}

/**
 * Anunță operatorul despre o anomalie, prin garda din SQL.
 *
 * Best-effort din construcție: fluxul care a produs anomalia nu are voie să
 * cadă pentru că n-a plecat un email despre ea. Deduplicarea, pragul și adresa
 * stau în `runlift.escaladeaza()` — aici nu se ia nicio decizie.
 */
export async function escaladeaza(
  tip: string,
  cheie: string,
  subiect: string,
  detaliu: string,
  editie?: number
): Promise<void> {
  try {
    await rpc("escaladeaza", {
      p_tip: tip,
      p_cheie: cheie,
      p_subiect: subiect,
      p_detaliu: detaliu,
      p_editie: editie ?? null,
    });
  } catch {
    // fără alertă, dar fără să stricăm fluxul care a chemat-o
  }
}

/** Corpul cererii, așa cum a venit; fiecare mod își verifică singur câmpurile. */
export type Payload = Record<string, unknown>;

/** Un mod de trimitere: primește cererea și întoarce răspunsul final. */
export type Mod = (payload: Payload, req: Request) => Promise<Response>;

/** Sesiune valabilă de backoffice. */
export const sesiuneValida = async (token: string): Promise<boolean> =>
  (await rpc<boolean>("admin_check_token", { p_token: token })) === true;

/** Cererea vine din baza noastră: poartă secretul de difuzare. */
export const secretValid = async (payload: Payload, req: Request): Promise<boolean> => {
  const provided = req.headers.get("x-broadcast-secret") ?? String(payload.secret ?? "");
  const expected = await rpc<string>("broadcast_secret", {});
  return !!expected && provided === expected;
};
