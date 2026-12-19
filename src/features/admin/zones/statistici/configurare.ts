/**
 * Ce a ales organizatorul pe ecranul Statistici: filtrele, graficul și
 * secțiunile vizibile. Se ține în browser (localStorage), ca ecranul să arate
 * la fel la următoarea deschidere; un JSON stricat sau vechi cade pe implicit.
 */
import type { FiltruGrup, Grupare } from './calcul';

export type Perioada = 'tot' | 'an' | '12' | '6' | '3' | 'alta';
export type Masura = 'medie' | 'oameni' | 'prezente' | 'antrenamente' | 'noi';
export type Fila = 'rezumat' | 'parc' | 'evenimente';
export type Sectiune = 'cifre' | 'grafic' | 'top' | 'zile' | 'retentie' | 'loiali' | 'editii' | 'fideli';

export const PERIOADE: [Perioada, string][] = [
  ['tot', 'De la început'],
  ['an', 'Anul acesta'],
  ['12', 'Ultimele 12 luni'],
  ['6', 'Ultimele 6 luni'],
  ['3', 'Ultimele 3 luni'],
  ['alta', 'Alte date…'],
];

export const MASURI: [Masura, string][] = [
  ['medie', 'Media la un antrenament'],
  ['oameni', 'Oameni diferiți'],
  ['prezente', 'Prezențe'],
  ['antrenamente', 'Antrenamente'],
  ['noi', 'Oameni noi'],
];

export const SECTIUNI: [Sectiune, string][] = [
  ['cifre', 'Cifrele din fiecare secțiune'],
  ['grafic', 'Graficul și tabelul pe perioade'],
  ['top', 'Cele mai pline antrenamente'],
  ['zile', 'Pe zile'],
  ['retentie', 'Cine rămâne'],
  ['loiali', 'Cei mai constanți'],
  ['editii', 'Edițiile'],
  ['fideli', 'Cei mai fideli la evenimente'],
];

/** Luni → duminică, cum le citește organizatorul. */
export const ZILE_FILTRU: [number, string][] = [
  [1, 'Lu'], [2, 'Ma'], [3, 'Mi'], [4, 'Jo'], [5, 'Vi'], [6, 'Sâ'], [0, 'Du'],
];

export type Configurare = {
  /** Secțiunea deschisă: rezumatul, grupul din parc sau evenimentele. */
  fila: Fila;
  perioada: Perioada;
  de: string;
  pana: string;
  zile: number[];
  membri: 'toti' | 'activi';
  organizatori: boolean;
  /** Gol = toate edițiile. */
  editii: number[];
  masura: Masura;
  grupare: Grupare;
  top: number;
  sectiuni: Sectiune[];
};

export const IMPLICIT: Configurare = {
  fila: 'rezumat',
  perioada: 'tot',
  de: '',
  pana: '',
  zile: [],
  membri: 'toti',
  organizatori: false,
  editii: [],
  masura: 'medie',
  grupare: 'luna',
  top: 10,
  sectiuni: SECTIUNI.map(([s]) => s),
};

const CHEIE = 'runlift_admin_statistici_v1';
const DATA = /^\d{4}-\d{2}-\d{2}$/;

const dintre = <T extends string>(lista: [T, string][], v: unknown, implicit: T): T =>
  lista.some(([k]) => k === v) ? (v as T) : implicit;

/** Citește ce s-a salvat; orice câmp nevalid ia valoarea implicită. */
export const citesteConfigurare = (brut: string | null): Configurare => {
  let c: Record<string, unknown> = {};
  try {
    const p = brut ? JSON.parse(brut) : null;
    if (p && typeof p === 'object') c = p;
  } catch { /* implicit */ }
  const numere = (v: unknown, ok: (n: number) => boolean) =>
    Array.isArray(v) ? [...new Set(v.filter((n): n is number => Number.isInteger(n) && ok(n)))] : [];
  return {
    fila: c.fila === 'parc' || c.fila === 'evenimente' ? c.fila : 'rezumat',
    perioada: dintre(PERIOADE, c.perioada, IMPLICIT.perioada),
    de: typeof c.de === 'string' && DATA.test(c.de) ? c.de : '',
    pana: typeof c.pana === 'string' && DATA.test(c.pana) ? c.pana : '',
    zile: numere(c.zile, (n) => n >= 0 && n <= 6),
    membri: c.membri === 'activi' ? 'activi' : 'toti',
    organizatori: c.organizatori === true,
    editii: numere(c.editii, (n) => n > 0),
    masura: dintre(MASURI, c.masura, IMPLICIT.masura),
    grupare: c.grupare === 'saptamana' ? 'saptamana' : 'luna',
    top: c.top === 5 || c.top === 20 ? c.top : 10,
    sectiuni: Array.isArray(c.sectiuni)
      ? SECTIUNI.map(([s]) => s).filter((s) => (c.sectiuni as unknown[]).includes(s))
      : IMPLICIT.sectiuni,
  };
};

export const incarcaConfigurare = (): Configurare => {
  try {
    return citesteConfigurare(localStorage.getItem(CHEIE));
  } catch {
    return IMPLICIT;
  }
};

export const salveazaConfigurare = (c: Configurare): void => {
  try {
    localStorage.setItem(CHEIE, JSON.stringify(c));
  } catch { /* browser fără stocare: rămâne doar pe ecran */ }
};

const primaZiDinLuna = (azi: string, inapoi: number) => {
  const y = Number(azi.slice(0, 4));
  const m = Number(azi.slice(5, 7)) - 1 - inapoi;
  const d = new Date(Date.UTC(y, m, 1));
  return d.toISOString().slice(0, 10);
};

/** Intervalul de date al perioadei, față de „azi" de la Chișinău. Lunile se iau întregi. */
export const interval = (c: Configurare, azi: string): { de: string | null; pana: string | null } => {
  switch (c.perioada) {
    case 'an': return { de: azi.slice(0, 4) + '-01-01', pana: null };
    case '12': return { de: primaZiDinLuna(azi, 11), pana: null };
    case '6': return { de: primaZiDinLuna(azi, 5), pana: null };
    case '3': return { de: primaZiDinLuna(azi, 2), pana: null };
    case 'alta': return { de: c.de || null, pana: c.pana || null };
    default: return { de: null, pana: null };
  }
};

export const filtruGrup = (c: Configurare, azi: string): FiltruGrup => ({
  ...interval(c, azi),
  zile: c.zile,
  membri: c.membri,
  organizatori: c.organizatori,
});

/** Câte filtre ale parcului diferă de implicit — pentru „Resetează (n)". Edițiile au filtrul lor. */
export const filtreActive = (c: Configurare): number =>
  [
    c.perioada !== 'tot',
    c.zile.length > 0,
    c.membri !== 'toti',
    c.organizatori,
  ].filter(Boolean).length;
