import type { SalaMembru } from '../api';
import type { Inscriere } from './api';

/**
 * Cine e aceeași persoană, din nume scrise fiecare altfel: „Guțu Victor” și „VICTOR GUTU”,
 * „Игорь Ионашко” și „Igor Ionasco”, „Andrei S.” cu @secuandrei. Aici se propune; leagă numai organizatorul.
 */

const CHIRILICE: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ж: 'j', з: 'z', и: 'i', й: 'i', к: 'c', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p',
  р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 't', ч: 'c', ш: 's', щ: 's', ъ: '', ы: 'i', ь: '', э: 'e', ю: 'iu', я: 'ia',
};

/** Fără diacritice, cu litere latine și cu aceeași scriere pentru sunetele pe care oamenii le scriu în mai multe feluri. */
export const simplifica = (text: string) => text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')
  .replace(/[а-я]/g, (litera) => CHIRILICE[litera] ?? litera)
  .replace(/sh/g, 's').replace(/k/g, 'c').replace(/y/g, 'i');
export const cuvinte = (nume: string) => simplifica(nume).split(/[^\p{L}]+/u).filter(Boolean);

/** O literă schimbată, în plus sau lipsă. */
const oGreseala = (a: string, b: string) => {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const [ra, rb] = [a.slice(i), b.slice(i)];
  return ra.slice(1) === rb.slice(1) || ra.slice(1) === rb || ra === rb.slice(1);
};

type Fel = 'exact' | 'initiala' | 'aproape';
const potrivesteCuvant = (a: string, b: string): Fel | null => {
  if (a === b) return 'exact';
  if ((a.length === 1 || b.length === 1) && a[0] === b[0]) return 'initiala';
  const scurt = Math.min(a.length, b.length);
  if (scurt >= 4 && (a.startsWith(b) || b.startsWith(a))) return 'aproape';
  return scurt >= 5 && oGreseala(a, b) ? 'aproape' : null;
};

/** Perechile de cuvinte dintre două nume, fiecare cuvânt folosit o dată, cele sigure întâi. */
const perechi = (a: string[], b: string[]) => {
  const ramase = [...b];
  const gasite = new Map<string, Fel>();
  for (const fel of ['exact', 'initiala', 'aproape'] as const) {
    for (const cuvant of a) {
      if (gasite.has(cuvant)) continue;
      const loc = ramase.findIndex((x) => potrivesteCuvant(cuvant, x) === fel);
      if (loc >= 0) { gasite.set(cuvant, fel); ramase.splice(loc, 1); }
    }
  }
  return gasite;
};

/** Ultimele 8 cifre: același număr e scris cu +373, cu 0 sau fără niciunul. */
const telefon = (t: string) => t.replace(/\D/g, '').slice(-8);

/**
 * Două înscrieri cu același email sau telefon sunt ale aceluiași om? Contactul singur nu ajunge: soții se
 * înscriu unul pe altul. Un nume doar asemănător (Victor, Victoria) nu trece peste două date de naștere diferite.
 */
const acelasiOm = (a: Inscriere, b: Inscriere): 'sigur' | 'probabil' | null => {
  if (a.email !== b.email && telefon(a.telefon) !== telefon(b.telefon)) return null;
  const [ca, cb] = [cuvinte(a.nume), cuvinte(b.nume)];
  const gasite = [...perechi(ca, cb).values()];
  if (!gasite.length) return null;
  const complet = gasite.length === Math.min(ca.length, cb.length);
  if (complet && !gasite.includes('aproape')) return 'sigur';
  if (a.nastere && a.nastere === b.nastere) return 'probabil';
  return complet && (!a.nastere || !b.nastere) ? 'probabil' : null;
};

/** Înscrierile, strânse pe oameni. Două grupuri legate de membri diferiți nu se unesc niciodată. */
export const grupeaza = (inscrieri: Inscriere[]): Inscriere[][] => {
  const grupuri = inscrieri.map((i) => ({ membru: i.membru, lista: [i] }));
  const grupul = new Map(inscrieri.map((i, n) => [i.id, grupuri[n]]));
  const uneste = (a: Inscriere, b: Inscriere) => {
    const [ga, gb] = [grupul.get(a.id)!, grupul.get(b.id)!];
    if (ga === gb || (ga.membru && gb.membru && ga.membru !== gb.membru)) return;
    ga.membru ??= gb.membru;
    for (const i of gb.lista) { ga.lista.push(i); grupul.set(i.id, ga); }
  };
  const probabile: [Inscriere, Inscriere][] = [];
  inscrieri.forEach((a, n) => inscrieri.slice(n + 1).forEach((b) => {
    if (a.membru && a.membru === b.membru) return uneste(a, b);
    const cat = acelasiOm(a, b);
    if (cat === 'sigur') uneste(a, b);
    if (cat === 'probabil') probabile.push([a, b]);
  }));
  for (const [a, b] of probabile) uneste(a, b);
  return [...new Set(grupul.values())].map((g) => g.lista);
};

/** `3` același nume, `2` destule semne ca să fie propus, `1` un singur cuvânt comun, `0` nimic. */
export type Potrivire = { nivel: 0 | 1 | 2 | 3; motiv: string };
const NIMIC: Potrivire = { nivel: 0, motiv: '' };

const potrivireNume = (nume: string, membru: SalaMembru): Potrivire => {
  const ale = cuvinte(nume);
  const gasite = perechi(ale, cuvinte(membru.full_name));
  const utilizator = simplifica(membru.telegram_username ?? '').replace(/[^a-z]/g, '');
  const inUtilizator = ale.filter((c) => c.length >= 4 && gasite.get(c) !== 'exact' && utilizator.includes(c));
  const cate = (fel: Fel) => [...gasite.values()].filter((f) => f === fel).length;
  // Două inițiale singure se potrivesc cu prea mulți oameni.
  const exacte = [...gasite].filter(([c, f]) => f === 'exact' && c.length > 1).length;
  if (exacte >= 2) return { nivel: 3, motiv: 'același nume' };
  const intregi = new Set([...[...gasite].filter(([, f]) => f !== 'initiala').map(([c]) => c), ...inUtilizator]);
  if (inUtilizator.length && intregi.size >= 2) return { nivel: 2, motiv: `numele se vede în @${membru.telegram_username}` };
  if (intregi.size >= 2) return { nivel: 2, motiv: 'nume aproape la fel' };
  if (exacte && cate('initiala')) return { nivel: 2, motiv: 'același prenume și aceeași inițială' };
  return intregi.size ? { nivel: 1, motiv: 'un nume comun' } : NIMIC;
};

/** Cât seamănă omul de la evenimente cu un membru, după cel mai bun dintre numele cu care s-a înscris. */
export const potriveste = (inscrieri: Inscriere[], membru: SalaMembru): Potrivire => {
  const dupaNume = [...new Set(inscrieri.map((i) => i.nume))].map((nume) => potrivireNume(nume, membru))
    .reduce((a, b) => (b.nivel > a.nivel ? b : a), NIMIC);
  if (!inscrieri.some((i) => i.din_cont === membru.id)) return dupaNume;
  // Din contul lui își poate înscrie și soția, deci contul singur nu trece peste nume.
  return dupaNume.nivel >= 2 ? { nivel: 3, motiv: 's-a înscris din contul legat de Telegram' }
    : { nivel: 2, motiv: 'înscris din contul acestui membru, dar numele diferă' };
};
