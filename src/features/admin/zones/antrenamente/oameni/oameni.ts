import { mutaZile } from '../../../../../shared/lib/zile';
import type { SalaMembru } from '../api';
import type { Inscriere, OameniDate } from './api';
import { cuvinte, grupeaza, potriveste } from './potrivire';

type Nastere = {
  zi: number; luna: number;
  /** Lipsește când data vine numai din Telegram. */
  an: number | null;
  dinTelegram: boolean;
  /** Alte date scrise la înscrieri, `YYYY-MM-DD`. */
  altele: string[];
};

export type Om = {
  cheie: string;
  nume: string;
  /** Alte nume cu care s-a înscris, ca organizatorul să vadă dacă au fost strânși doi oameni. */
  alteNume: string[];
  inscrieri: Inscriere[];
  editii: number[];
  membru: SalaMembru | null;
  nastere: Nastere | null;
};

export const aIesit = (m: SalaMembru) => m.telegram_membership === 'left' || m.telegram_membership === 'kicked';

/** Valorile, de la cea mai folosită; la egalitate, cea mai recentă întâi. */
const dupaFolosire = (valori: string[]) => {
  const cate = new Map<string, number>();
  for (const v of [...valori].reverse()) cate.set(v, (cate.get(v) ?? 0) + 1);
  return [...cate].sort((a, b) => b[1] - a[1]).map(([v]) => v);
};

const nastereOmului = (inscrieri: Inscriere[], telegram?: { zi: number; luna: number }): Nastere | null => {
  // Data scrisă de cele mai multe ori: o greșeală de tastare se face o dată.
  const date = dupaFolosire(inscrieri.flatMap((i) => i.nastere ?? []));
  const laFel = (iso: string) => !telegram || (Number(iso.slice(8)) === telegram.zi && Number(iso.slice(5, 7)) === telegram.luna);
  const aleasa = date.find(laFel);
  if (!telegram && !aleasa) return null;
  return {
    zi: telegram?.zi ?? Number(aleasa!.slice(8)), luna: telegram?.luna ?? Number(aleasa!.slice(5, 7)),
    an: aleasa ? Number(aleasa.slice(0, 4)) : null, dinTelegram: !!telegram, altele: date.filter((d) => d !== aleasa),
  };
};

/** Numele scris de cele mai multe ori și celelalte, fără cele care diferă doar prin ordine sau diacritice. */
const numeleOmului = (inscrieri: Inscriere[]) => {
  const dupaCuvinte = new Map<string, string>();
  for (const nume of dupaFolosire(inscrieri.map((i) => i.nume.trim()))) {
    const cheie = cuvinte(nume).sort().join(' ');
    if (!dupaCuvinte.has(cheie)) dupaCuvinte.set(cheie, nume);
  }
  const [nume, ...alteNume] = dupaCuvinte.values();
  return { nume, alteNume };
};

/**
 * Toți oamenii: cei de la evenimente, cu membrul lor dacă e legat, și cei din grup fără nicio înscriere legată.
 * Cine a ieșit din grup și n-a fost la niciun eveniment rămâne numai în arhiva din Membri.
 */
export const oamenii = (date: OameniDate, membri: SalaMembru[]): Om[] => {
  const dupaId = new Map(membri.map((m) => [m.id, m]));
  const zile = new Map(date.zile_grup.map((z) => [z.membru, z]));
  const deLaEvenimente = grupeaza(date.inscrieri).map((inscrieri): Om => {
    const membru = dupaId.get(inscrieri.find((i) => i.membru)?.membru ?? '') ?? null;
    return {
      cheie: inscrieri[0].id, inscrieri, membru, ...numeleOmului(inscrieri),
      editii: [...new Set(inscrieri.map((i) => i.editie))].sort((a, b) => a - b),
      nastere: nastereOmului(inscrieri, membru ? zile.get(membru.id) : undefined),
    };
  });
  const legati = new Set(deLaEvenimente.map((om) => om.membru?.id));
  return [...deLaEvenimente, ...membri.filter((m) => !legati.has(m.id) && !aIesit(m)).map((membru): Om => ({
    cheie: membru.id, nume: membru.full_name, alteNume: [], inscrieri: [], editii: [], membru, nastere: nastereOmului([], zile.get(membru.id)),
  }))].sort((a, b) => a.nume.localeCompare(b.nume, 'ro'));
};

export type Propunere = { om: Om; membru: SalaMembru; motiv: string };

/** Perechile destul de sigure ca să merite o apăsare, numai cu cei care sunt acum în grup. */
export const propuneri = (oameni: Om[], membri: SalaMembru[]): Propunere[] => {
  const inGrup = membri.filter((m) => !aIesit(m));
  return oameni.filter((om) => om.inscrieri.length && !om.membru).flatMap((om) => {
    const [prima] = inGrup.map((membru) => ({ membru, ...potriveste(om.inscrieri, membru) })).sort((a, b) => b.nivel - a.nivel);
    return prima && prima.nivel >= 2 ? [{ om, ...prima }] : [];
  }).sort((a, b) => b.nivel - a.nivel);
};

export type Aniversare = { data: string; pesteZile: number; implineste: number | null };

/** Următoarea zi de naștere, de azi înainte. 29 februarie cade pe 28 în anii care n-o au. */
export const urmatoareaAniversare = (n: Nastere, azi: string): Aniversare => {
  const inAnul = (an: number) => {
    const bisect = new Date(Date.UTC(an, 1, 29)).getUTCMonth() === 1;
    const zi = n.luna === 2 && n.zi === 29 && !bisect ? 28 : n.zi;
    return `${an}-${String(n.luna).padStart(2, '0')}-${String(zi).padStart(2, '0')}`;
  };
  const anul = Number(azi.slice(0, 4));
  const data = inAnul(anul) >= azi ? inAnul(anul) : inAnul(anul + 1);
  return { data, pesteZile: Math.round((Date.parse(data) - Date.parse(azi)) / 86_400_000), implineste: n.an && Number(data.slice(0, 4)) - n.an };
};

export type OmCuAniversare = Om & { aniversare: Aniversare };

/** Oamenii cu data știută, în ordinea în care vine ziua lor. */
export const dupaAniversare = (oameni: Om[], azi: string): OmCuAniversare[] =>
  oameni.flatMap((om) => (om.nastere ? [{ ...om, aniversare: urmatoareaAniversare(om.nastere, azi) }] : []))
    .sort((a, b) => a.aniversare.pesteZile - b.aniversare.pesteZile);

/** Cele din următoarele 30 de zile; dacă nu e niciuna, prima care vine, cu toți cei născuți atunci. */
export const aniversariApropiate = (oameni: Om[], azi: string): OmCuAniversare[] => {
  const toate = dupaAniversare(oameni, azi);
  const limita = mutaZile(azi, 30);
  const apropiate = toate.filter((om) => om.aniversare.data <= limita);
  return apropiate.length ? apropiate : toate.filter((om) => om.aniversare.pesteZile === toate[0].aniversare.pesteZile);
};
