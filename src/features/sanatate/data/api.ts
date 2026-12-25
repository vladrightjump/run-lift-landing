import { SUPABASE } from '../../../shared/lib/backend';
import { memberToken } from '../../../shared/lib/googleMember';
import { rpcStrict } from '../../../shared/lib/rpc';

/** Textul acordului de pe ecranul de conectare. Schimbi textul, schimbi data. */
export const ACORD = '2026-12-25';

export type Faza = 'deep' | 'light' | 'rem' | 'awake';
/** Minutele se numără de la miezul nopții zilei în care te trezești; seara dinainte e negativă. */
export type Noapte = {
  minutes: number; deep: number | null; light: number | null; rem: number | null; awake: number | null;
  from: number | null; to: number | null; stages: [number, number, Faza][];
};
export type ZiCeas = {
  day: string; sleep: Noapte | null; resting: number | null; hrv: number | null;
  /** 144 de valori, câte una la zece minute. */
  heart: (number | null)[] | null;
};
export type AntrenamentCeas = {
  id: string; day: string; start: number; sport: number; seconds: number; meters: number | null; bpm: number | null;
  /** Câte o valoare pe minut. */
  heart: (number | null)[] | null;
  /** S-a suprapus cu un antrenament Run + Lift. */
  group: boolean;
};
export type DateCeas = {
  access: boolean;
  link: { provider: 'coros'; synced_at: string | null; lost: boolean; left: number } | null;
  days: ZiCeas[]; workouts: AntrenamentCeas[];
};

export async function citesteCeas(id: string, signal?: AbortSignal) {
  const date = await rpcStrict<DateCeas | null>('member_watch', { p_token: memberToken(id) }, signal);
  if (typeof date?.access !== 'boolean' || !Array.isArray(date.days) || !Array.isArray(date.workouts)) throw new Error('invalid_result');
  return date;
}

/** Eroarea spusă de funcția Edge: `lost`, `busy`, `refused`, `state`, `unavailable`… */
export class EroareCeas extends Error {}

export async function cereCeas<T>(id: string, action: 'start' | 'finish' | 'sync' | 'disconnect', date: object = {}): Promise<T> {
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
/** COROS întoarce omul la `/cont?code=…&state=…`. Codul iese din adresă la prima citire. */
export function iaIntoarcerea(): Intoarcere | undefined {
  const adresa = new URL(window.location.href);
  if (!raspunsulMarcii()) return undefined;
  const state = adresa.searchParams.get('state')!;
  const code = adresa.searchParams.get('code') ?? undefined;
  for (const nume of ['code', 'state', 'error', 'error_description', 'error_uri', 'iss']) adresa.searchParams.delete(nume);
  window.history.replaceState(window.history.state, '', adresa.pathname + adresa.search + '#sanatate');
  return { state, code };
}
