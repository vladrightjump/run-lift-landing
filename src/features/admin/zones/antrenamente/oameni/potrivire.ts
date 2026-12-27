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
  .replace(/sh/g, 's').replace(/k/g, 'c').replace(/y/g, 'i').replace(/x/g, 'cs');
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
export const telefon = (t: string) => t.replace(/\D/g, '').slice(-8);

/** Cât seamănă două nume, fără să ne uităm la contact sau la data nașterii. */
const comparaNume = (a: string, b: string) => {
  const [ca, cb] = [cuvinte(a), cuvinte(b)];
  const gasite = [...perechi(ca, cb).values()];
  const scurt = Math.min(ca.length, cb.length);
  return {
    comun: gasite.length > 0,
    /** Fiecare cuvânt al numelui mai scurt are pereche. */
    complet: scurt > 0 && gasite.length === scurt,
    aproape: gasite.includes('aproape'),
    /** Același nume, nu doar un prenume sau o inițială. */
    acelasi: scurt > 0 && gasite.filter((f) => f === 'exact').length === scurt && (scurt > 1 || ca.length === cb.length),
  };
};

const aceeasiZi = (a: Inscriere, b: Inscriere) => !!a.nastere && a.nastere === b.nastere;
/** Un nume doar asemănător (Victor și Victoria, Dima și Maxim Dima) nu trece peste două date de naștere diferite. */
const seContrazic = (a: Inscriere, b: Inscriere) =>
  !!a.nastere && !!b.nastere && a.nastere !== b.nastere && !comparaNume(a.nume, b.nume).acelasi;

/** Două înscrieri cu același email sau telefon. Contactul singur nu ajunge: soții se înscriu unul pe altul. */
const acelasiOm = (a: Inscriere, b: Inscriere): 'sigur' | 'probabil' | null => {
  if (a.email !== b.email && telefon(a.telefon) !== telefon(b.telefon)) return null;
  const { comun, complet, aproape } = comparaNume(a.nume, b.nume);
  if (!comun || seContrazic(a, b)) return null;
  if (complet && !aproape) return 'sigur';
  return complet || aceeasiZi(a, b) ? 'probabil' : null;
};

/** Doi oameni nu devin unul printr-o a treia înscriere care seamănă cu amândoi („Dima” între Alina Dima și Maxim Dima). */
const seExclud = (a: Inscriere[], b: Inscriere[]) => {
  const ziComuna = a.some((x) => b.some((y) => aceeasiZi(x, y)));
  return a.some((x) => b.some((y) => seContrazic(x, y) || (!ziComuna && !comparaNume(x.nume, y.nume).complet)));
};

/** Înscrierile, strânse pe oameni. Două grupuri legate de membri diferiți nu se unesc niciodată. */
export const grupeaza = (inscrieri: Inscriere[]): Inscriere[][] => {
  const grupuri = inscrieri.map((i) => ({ membru: i.membru, lista: [i] }));
  const grupul = new Map(inscrieri.map((i, n) => [i.id, grupuri[n]]));
  const uneste = (a: Inscriere, b: Inscriere, legate = false) => {
    const [ga, gb] = [grupul.get(a.id)!, grupul.get(b.id)!];
    if (ga === gb || (ga.membru && gb.membru && ga.membru !== gb.membru)) return;
    if (!legate && seExclud(ga.lista, gb.lista)) return;
    ga.membru ??= gb.membru;
    for (const i of gb.lista) { ga.lista.push(i); grupul.set(i.id, ga); }
  };
  const toate = inscrieri.flatMap((a, n) => inscrieri.slice(n + 1).map((b) => [a, b] as const));
  // Întâi ce a legat organizatorul, apoi numele sigure, apoi cele doar asemănătoare.
  for (const [a, b] of toate) if (a.membru && a.membru === b.membru) uneste(a, b, true);
  for (const fel of ['sigur', 'probabil'] as const) for (const [a, b] of toate) if (acelasiOm(a, b) === fel) uneste(a, b);
  const loc = new Map(inscrieri.map((i, n) => [i.id, n]));
  return [...new Set(grupul.values())].map((g) => g.lista.sort((a, b) => loc.get(a.id)! - loc.get(b.id)!));
};

/**
 * `4` același nume, `3` destule semne în nume, `2` numai contul de pe site, `1` un singur cuvânt comun, `0` nimic.
 * De la `2` în sus se propune.
 */
export type Potrivire = { nivel: 0 | 1 | 2 | 3 | 4; motiv: string };
const NIMIC: Potrivire = { nivel: 0, motiv: '' };

const potrivireNume = (nume: string, membru: SalaMembru): Potrivire => {
  const ale = cuvinte(nume);
  const gasite = perechi(ale, cuvinte(membru.full_name));
  const utilizator = simplifica(membru.telegram_username ?? '').replace(/[^a-z]/g, '');
  const inUtilizator = ale.filter((c) => c.length >= 4 && gasite.get(c) !== 'exact' && utilizator.includes(c));
  const cate = (fel: Fel) => [...gasite.values()].filter((f) => f === fel).length;
  // Două inițiale singure se potrivesc cu prea mulți oameni.
  const exacte = [...gasite].filter(([c, f]) => f === 'exact' && c.length > 1).length;
  if (exacte >= 2) {
    return comparaNume(nume, membru.full_name).complet ? { nivel: 4, motiv: 'același nume' } : { nivel: 3, motiv: 'două nume comune' };
  }
  const intregi = new Set([...[...gasite].filter(([, f]) => f !== 'initiala').map(([c]) => c), ...inUtilizator]);
  if (inUtilizator.length && intregi.size >= 2) return { nivel: 3, motiv: `numele se vede în @${membru.telegram_username}` };
  if (intregi.size >= 2) return { nivel: 3, motiv: 'nume aproape la fel' };
  if (exacte && cate('initiala')) return { nivel: 3, motiv: 'același prenume și aceeași inițială' };
  return intregi.size ? { nivel: 1, motiv: 'un nume comun' } : NIMIC;
};

/** Cât seamănă omul de la evenimente cu un membru, după cel mai bun dintre numele cu care s-a înscris. */
export const potriveste = (inscrieri: Inscriere[], membru: SalaMembru): Potrivire => {
  const dupaNume = [...new Set(inscrieri.map((i) => i.nume))].map((nume) => potrivireNume(nume, membru))
    .reduce((a, b) => (b.nivel > a.nivel ? b : a), NIMIC);
  if (!inscrieri.some((i) => i.din_cont === membru.id)) return dupaNume;
  // Din contul lui își poate înscrie și soția, deci contul singur nu trece peste nume.
  return dupaNume.nivel >= 3 ? { nivel: 4, motiv: 's-a înscris din contul legat de Telegram' }
    : { nivel: 2, motiv: 'înscris din contul acestui membru, dar numele diferă' };
};
