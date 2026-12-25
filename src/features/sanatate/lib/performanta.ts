import type { CifreCeas, FormaCeas } from '../data/api';
import { AZI, luneaDin, valori, type Antrenament, type Fel, type Zi } from './zile';
import { km, mii, ore } from './text';

/** Douăsprezece săptămâni încap întregi în cele 90 de zile, oricare ar fi ziua de azi. */
const SAPTAMANI = 12;
export type Sapt = { luni: number; zile: Zi[]; antr: Antrenament[] };
export function saptamanile(zile: Zi[]): Sapt[] {
  const prima = luneaDin(zile, AZI) - (SAPTAMANI - 1) * 7;
  return Array.from({ length: SAPTAMANI }, (_, k) => {
    const luni = prima + k * 7, ale = zile.slice(luni, luni + 7);
    return { luni, zile: ale, antr: ale.flatMap((z) => z.antr) };
  });
}

export type Masura = { nume: string; din: (a: Antrenament) => number | null; arata: (v: number) => string; treapta: (v: number) => string; pas: number };
export const MASURI = {
  timp: { nume: 'Timp', din: (a) => a.minute, arata: ore, treapta: (v) => v / 60 + ' h', pas: 60 },
  km: { nume: 'Km alergați', din: (a) => a.fel === 'alergare' || a.fel === 'hibrid' ? a.km : 0, arata: km, treapta: String, pas: 5 },
  sarcina: { nume: 'Încărcare', din: (a) => a.fisa.load ?? null, arata: mii, treapta: mii, pas: 50 },
  calorii: { nume: 'Calorii', din: (a) => a.fisa.kcal ?? null, arata: (v) => mii(v) + ' kcal', treapta: mii, pas: 500 },
  sesiuni: { nume: 'Antrenamente', din: () => 1, arata: String, treapta: String, pas: 1 },
} satisfies Record<string, Masura>;

/** Suma unei măsuri. `null` când au fost antrenamente, dar niciunul nu are valoarea. */
export function suma(antr: Antrenament[], { din }: Masura): number | null {
  const v = valori(antr.map(din));
  return antr.length && !v.length ? null : v.reduce((a, b) => a + b, 0);
}
/** Media celor patru săptămâni dinaintea celei alese. */
export function mediaDinainte(sapt: Sapt[], k: number, masura: Masura): number | null {
  if (k < 4) return null;
  return sapt.slice(k - 4, k).reduce((s, x) => s + (suma(x.antr, masura) ?? 0), 0) / 4;
}

/** Cea mai nouă zi, până la `i`, în care ceasul a trimis valoarea. */
export const ultimaCu = (zile: Zi[], cheie: keyof CifreCeas, i = AZI) => zile.filter((z) => z.i <= i && z.cifre[cheie] !== undefined).at(-1);

/** Cât s-a schimbat o valoare a formei față de acum patru săptămâni. Nu inventează un început: cere o zi de atunci. */
export function schimbarea(zile: Zi[], cheie: 'vo2max' | 'pace' | 'threshold' | 'level'): { acum: number; atunci: number | null } | null {
  const acum = ultimaCu(zile, cheie);
  if (!acum) return null;
  return { acum: acum.cifre[cheie]!, atunci: ultimaCu(zile, cheie, acum.i - 28)?.cifre[cheie] ?? null };
}

export type Alergarea = Antrenament & { km: number; ritm: number };
/** Alergările de cel puțin un kilometru, cu ritmul mediu în secunde pe kilometru. */
export const alergarile = (zile: Zi[]): Alergarea[] => zile.flatMap((z) => z.antr)
  .flatMap((a) => a.fel === 'alergare' && a.km && a.km >= 1 ? [{ ...a, km: a.km, ritm: a.secunde / a.km }] : []);

export const CURSE = [
  { cheie: 'k5', nume: '5 km', km: 5 }, { cheie: 'k10', nume: '10 km', km: 10 },
  { cheie: 'k21', nume: 'Semimaraton', km: 21.0975 }, { cheie: 'k42', nume: 'Maraton', km: 42.195 },
] as const satisfies { cheie: keyof FormaCeas; nume: string; km: number }[];

export const FELURI: Record<Fel, string> = { alergare: 'Alergare', hibrid: 'Hibrid', sala: 'Sală', alt: 'Altele' };
export type Filtru = 'toate' | 'grup' | Fel;
export const trece = (a: Antrenament, f: Filtru) => f === 'toate' || (f === 'grup' ? a.grup : a.fel === f && !a.grup);

/** Măsurile unei zile, așa cum le trimite ceasul. `cumulativ`: crește până la miezul nopții, deci azi e doar „până acum”. */
export const ZILNICE = {
  kcal: { nume: 'Calorii active', arata: (v: number) => mii(v) + ' kcal', treapta: mii, pas: 200, cumulativ: true },
  steps: { nume: 'Pași', arata: mii, treapta: mii, pas: 2000, cumulativ: true },
  recovery: { nume: 'Recuperare', arata: (v: number) => v + '%', treapta: (v: number) => v + '%', pas: 25, cumulativ: false },
  stress: { nume: 'Stres', arata: String, treapta: String, pas: 25, cumulativ: false },
} satisfies Partial<Record<keyof CifreCeas, { nume: string; arata: (v: number) => string; treapta: (v: number) => string; pas: number; cumulativ: boolean }>>;
export type Zilnica = keyof typeof ZILNICE;
