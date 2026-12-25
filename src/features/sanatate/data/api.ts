import { SUPABASE } from '../../../shared/lib/backend';
import { memberToken } from '../../../shared/lib/googleMember';
import { rpcStrict } from '../../../shared/lib/rpc';
import type { Marca } from '../lib/marci';

/** Versiunea acordului de pe ecranul de conectare. Schimbi un text din `lib/marci.ts`, schimbi data. */
export const ACORD = '2026-12-25-2';

export type Faza = 'deep' | 'light' | 'rem' | 'awake';
/** Minutele se numără de la miezul nopții zilei în care te trezești; seara dinainte e negativă. */
export type Noapte = {
  minutes: number; deep: number | null; light: number | null; rem: number | null; awake: number | null;
  from: number | null; to: number | null; stages: [number, number, Faza][];
};
/** Ziua în cifre. O cheie lipsă înseamnă că ceasul nu a trimis valoarea; ritmurile sunt în secunde pe kilometru. */
export type CifreCeas = Partial<Record<
  'steps' | 'kcal' | 'active' | 'stress' | 'low' | 'high' | 'load7' | 'load42' | 'recovery' | 'vo2max' | 'level' | 'pace' | 'threshold', number>>;
export type Tura = { name?: string; rest?: true } & Partial<Record<'seconds' | 'meters' | 'bpm' | 'max' | 'power' | 'cadence', number>>;
export type FisaCeas = { focus?: string; laps?: Tura[] } & Partial<Record<
  'total' | 'adjusted' | 'best' | 'cadence' | 'stride' | 'power' | 'up' | 'down' | 'kcal' | 'load' | 'aerobic' | 'anaerobic', number>>;
/** Forma de acum și timpii estimați de marcă la 5, 10, 21 și 42 km, în secunde. */
export type FormaCeas = Partial<Record<'vo2max' | 'level' | 'pace' | 'resting' | 'k5' | 'k10' | 'k21' | 'k42', number>>;
export type ZiCeas = {
  day: string; sleep: Noapte | null; resting: number | null; hrv: number | null;
  /** 144 de valori, câte una la zece minute. */
  heart: (number | null)[] | null;
  stats: CifreCeas | null;
};
export type AntrenamentCeas = {
  id: string; day: string; start: number; sport: number; seconds: number; meters: number | null; bpm: number | null;
  /** Câte o valoare pe minut. */
  heart: (number | null)[] | null;
  /** S-a suprapus cu un antrenament Run + Lift. */
  group: boolean;
  details: FisaCeas | null;
};
export type DateCeas = {
  access: boolean;
  /** Mărcile care se pot conecta acum. */
  brands: Marca[];
  link: {
    provider: Marca; synced_at: string | null; lost: boolean; left: number;
    /** Omul a dat acordul la textul de acum. Altfel zilele noi nu mai vin. */
    agreed: boolean;
    fitness: FormaCeas | null;
  } | null;
  days: ZiCeas[]; workouts: AntrenamentCeas[];
};

export async function citesteCeas(id: string, signal?: AbortSignal) {
  const date = await rpcStrict<DateCeas | null>('member_watch', { p_token: memberToken(id) }, signal);
  if (typeof date?.access !== 'boolean' || !Array.isArray(date.days) || !Array.isArray(date.workouts)) throw new Error('invalid_result');
  // Baza dinaintea migrării `ceas-marci` nu trimite mărcile: acolo se poate conecta numai COROS.
  return { ...date, brands: date.brands ?? ['coros'] };
}

/** Eroarea spusă de funcția Edge: `lost`, `busy`, `consent`, `refused`, `state`, `unavailable`… */
export class EroareCeas extends Error {}

export async function cereCeas<T>(id: string, action: 'start' | 'finish' | 'sync' | 'consent' | 'disconnect', date: object = {}): Promise<T> {
  const response = await fetch(SUPABASE.url + '/functions/v1/watch-coros', {
    method: 'POST', cache: 'no-store',
    headers: { apikey: SUPABASE.publishableKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, session: memberToken(id), ...date }),
  });
  const rezultat = await response.json().catch(() => null) as (T & { error?: string }) | null;
  if (!response.ok || !rezultat) throw new EroareCeas(rezultat?.error ?? 'unavailable');
  return rezultat;
}

export type Intoarcere = { state: string; code?: string };
/** Cum s-a întors omul de la marcă, dacă pagina s-a deschis așa. Nu schimbă adresa. */
export function raspunsulMarcii(): 'acceptat' | 'refuzat' | undefined {
  const q = new URLSearchParams(window.location.search);
  if (!q.has('state')) return undefined;
  return q.has('code') ? 'acceptat' : q.has('error') ? 'refuzat' : undefined;
}
/** Marca întoarce omul la `/cont?code=…&state=…`. Codul iese din adresă la prima citire. */
export function iaIntoarcerea(): Intoarcere | undefined {
  const adresa = new URL(window.location.href);
  if (!raspunsulMarcii()) return undefined;
  const state = adresa.searchParams.get('state')!;
  const code = adresa.searchParams.get('code') ?? undefined;
  for (const nume of ['code', 'state', 'error', 'error_description', 'error_uri', 'iss']) adresa.searchParams.delete(nume);
  window.history.replaceState(window.history.state, '', adresa.pathname + adresa.search + '#sanatate');
  return { state, code };
}
