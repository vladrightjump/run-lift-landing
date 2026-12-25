// Funcție Edge Supabase — trimite emailuri prin Resend, în stilistica Run + Lift.
//
// Moduri:
//  • "admin"     — trimitere în masă din backoffice; necesită token de admin.
//  • "confirm"   — confirmare automată după înscriere (UUID recent).
//  • "broadcast" — trimitere către toți participanții ediției curente; folosit de
//                  reminderele programate. Protejat cu secret (header
//                  x-broadcast-secret). `payload.template` alege șablonul, ca un
//                  orar cu mai multe remindere să poată trimite texte diferite
//                  („cu 3 zile înainte" ≠ „azi alergăm") prin același mod.
//  • "preview"   — randează un șablon prin `renderHtml()` și ÎNTOARCE HTML-ul,
//                  fără să trimită și fără să scrie în jurnal; token de admin.
//  • "replay"    — rejoacă o trimitere eșuată prin fluxul modului ei,
//                  reconstruind mesajul din șablon, nu din jurnal; token de admin.
//  • "alert"     — o anomalie de flux, către operator. Declanșat de
//                  `runlift.escaladeaza()` prin pg_net; secret de difuzare.
//  • "anunt"     — anunțul unei ediții noi către toți participanții de până acum,
//                  o dată pe persoană, cu dezabonare; token de admin. Lista o
//                  rezolvă `runlift.anunt_recipients()`, nu clientul.
//
// Fiecare încercare de trimitere, în orice mod, lasă un rând în `runlift.email_log`
// (via RPC `log_emails`): adresă, subiect, text, status + răspunsul providerului la
// eșec. Adminul îl citește din /admin → „Livrare". Logarea e best-effort — dacă pică,
// emailul rămâne trimis, doar urma se pierde.
//
// Conținutul emailurilor NU e hardcodat aici: subiectul + textul vin din tabelul
// `email_templates` (editabile din /admin → „Șabloane de email"), iar badge-ul din
// capul fiecărui email din `email_templates.event_badge`. Textele de rezervă din
// `moduri/` sunt doar plase de siguranță generice (fără dată), folosite doar dacă DB-ul
// nu răspunde — ca să nu pice trimiterea. La ediție nouă NU se mai atinge codul:
// schimbi șabloanele + badge-ul din /admin (sau din DB).
//
// Fișierul ăsta doar primește cererea și alege modul. `baza.ts` ține accesul la DB și
// jurnalul, `mesaj.ts` textul și HTML-ul, `trimitere.ts` apelul spre Resend, iar fiecare
// mod stă în `moduri/`.

import { CORS, json, origineaPentru, RESEND_API_KEY, type Mod, type Payload } from "./baza.ts";
import { access } from "./moduri/access.ts";
import { admin } from "./moduri/admin.ts";
import { alerta } from "./moduri/alert.ts";
import { anunt } from "./moduri/anunt.ts";
import { broadcast } from "./moduri/broadcast.ts";
import { info } from "./moduri/info.ts";
import { confirm, promoted } from "./moduri/inscriere.ts";
import { preview } from "./moduri/preview.ts";
import { replay } from "./moduri/replay.ts";

// `Map`, nu obiect: un mod numit „constructor" ar găsi altfel ceva de chemat.
const MODURI = new Map<unknown, Mod>([
  ["preview", preview],
  ["alert", alerta],
  ["access", access],
  ["replay", replay],
  ["anunt", anunt],
  ["admin", admin],
  ["confirm", confirm],
  ["promoted", promoted],
  ["info", info],
  ["broadcast", broadcast],
]);

const raspunde = async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json(405, { error: "method_not_allowed" });

  let payload: Payload;
  try {
    payload = await req.json();
  } catch {
    return json(400, { error: "bad_json" });
  }

  const mode = payload.mode;

  // Verificarea cheii de Resend s-a mutat AICI, sub citirea modului: `preview`
  // nu trimite nimic, deci n-are de ce să depindă de provider. Toate celelalte
  // moduri o trec exact ca înainte.
  if (mode !== "preview" && !RESEND_API_KEY) {
    return json(500, { error: "resend_not_configured" });
  }

  const trimite = MODURI.get(mode);
  return trimite ? trimite(payload, req) : json(400, { error: "unknown_mode" });
};

Deno.serve(async (req: Request) => {
  const res = await raspunde(req);
  res.headers.set("Access-Control-Allow-Origin", origineaPentru(req));
  return res;
});
