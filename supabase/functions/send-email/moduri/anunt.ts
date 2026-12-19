import { anunt as trimiteAnunt, type DepsAnunt } from "../anunt.ts";
import { json, logSends, rpc, SUPABASE_URL, type Mod } from "../baza.ts";
import { fillVars, loadBadge, loadConfig } from "../mesaj.ts";
import { sendOne } from "../trimitere.ts";

export const depsAnunt: DepsAnunt = {
  rpc,
  sendOne,
  logSends,
  loadConfig,
  loadBadge,
  fillVars: (text, nume, email) => fillVars(text, nume, email),
  pauza: (ms) => new Promise((r) => setTimeout(r, ms)),
  supabaseUrl: SUPABASE_URL,
};

// ANUNT: ediție nouă, către toți participanții de până acum
// Logica stă în `../anunt.ts`, ca să fie testabilă din vitest.
export const anunt: Mod = async (payload) => {
  const r = await trimiteAnunt(payload, depsAnunt);
  return json(r.status, r.body);
};
