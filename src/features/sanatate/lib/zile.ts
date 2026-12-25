import { FUS } from '../../../shared/lib/formatare';
import type { AntrenamentCeas, CifreCeas, DateCeas, Faza, FisaCeas, Noapte } from '../data/api';

/** Pagina lucrează cu 90 de zile la rând: ultima e azi. O zi fără ceas are valori `null`. */
export const ZILE_CEAS = 90;
export const AZI = ZILE_CEAS - 1;
/** Cu mai puține valori, „de obicei” ar fi o întâmplare. */
const MINIM_OBISNUIT = 7;
const MS_ZI = 86_400_000;

export type Metrica = 'somn' | 'puls' | 'hrv';
/** De la minutul, până la minutul și faza; fără fază când marca nu o spune. */
type BucataSomn = [number, number, Faza | null];
/** Minutele ușoare, medii și grele. */
export type Efort = [number, number, number];
export type Fel = 'alergare' | 'hibrid' | 'sala' | 'alt';
export type Antrenament = {
  id: string; i: number; nume: string; fel: Fel; grup: boolean;
  /** Minutul din zi la care începe. */
  start: number; secunde: number; minute: number; km: number | null; bpm: number | null; inima: (number | null)[] | null; efort: Efort | null;
  fisa: FisaCeas;
};
export type Zi = {
  i: number; iso: string; w: number; nr: number; luna: number;
  noapte: Noapte | null;
  /** Somnul dintre cele două miezuri de noapte: sfârșitul nopții trecute și începutul celei următoare. */
  somnPeCadran: BucataSomn[];
  inima: (number | null)[] | null; antr: Antrenament[]; minute: number; efort: Efort; cifre: CifreCeas;
} & Record<Metrica, number | null>;

const NUME: [RegExp, string][] = [
  [/^101$/, 'Alergare pe bandă'], [/^102$/, 'Alergare trail'], [/^103$/, 'Alergare pe pistă'], [/^10[4-6]$/, 'Drumeție'], [/^100$/, 'Alergare'],
  [/^2\d\d$/, 'Bicicletă'], [/^3\d\d$/, 'Înot'], [/^402$/, 'Forță'], [/^4\d\d$/, 'Cardio'], [/^5\d\d$/, 'Schi'], [/^70[01]$/, 'Vâslit'],
  [/^8\d\d$/, 'Escaladă'], [/^900$/, 'Mers'], [/^90[45]$/, 'Yoga'], [/^10\d\d$/, 'Joc cu mingea'], [/^1200$/, 'Hibrid'],
];
const numeSport = (cod: number) => NUME.find(([forma]) => forma.test(String(cod)))?.[1] ?? 'Antrenament';

const felul = (cod: number): Fel => cod >= 100 && cod <= 103 ? 'alergare' : cod === 1200 ? 'hibrid' : cod >= 400 && cod <= 402 ? 'sala' : 'alt';

export const valori = (sir: (number | null)[] | null) => (sir ?? []).filter((v) => v !== null);

/**
 * Pulsul maxim văzut la antrenamente, din care se împarte efortul. Sub trei antrenamente cu puls
 * maximul ar fi al unei zile ușoare și totul ar părea greu.
 */
export function pulsMaxim(antr: Pick<AntrenamentCeas, 'heart'>[]) {
  const varfuri = antr.map(({ heart }) => valori(heart)).filter((v) => v.length).map((v) => Math.max(...v));
  return varfuri.length < 3 ? null : Math.max(...varfuri);
}

/** Marginile zonelor 1–5, ca parte din pulsul de prag (zonele de alergare ale lui Joe Friel). */
const MARGINI = [0.85, 0.9, 0.95, 1];
/**
 * După ce se împarte efortul: pulsul de prag spus de ceas sau, fără el, maximul văzut la antrenamente.
 * `usor` și `greu` sunt primul puls mediu și primul puls greu. `zone` există numai cu prag.
 */
export type Repere = { prag: number | null; maxim: number | null; usor: number; greu: number; zone: number[] | null };
export function reperele(date: Pick<DateCeas, 'days' | 'workouts'>): Repere | null {
  const prag = date.days.filter((d) => d.stats?.threshold).at(-1)?.stats?.threshold ?? null;
  const maxim = pulsMaxim(date.workouts);
  if (prag) {
    const zone = MARGINI.map((m) => Math.ceil(prag * m));
    return { prag, maxim, usor: zone[1], greu: zone[2], zone };
  }
  return maxim ? { prag, maxim, usor: Math.ceil(maxim * 0.78), greu: Math.floor(maxim * 0.88) + 1, zone: null } : null;
}

/** Minutele de sub fiecare margine, ultima coloană fiind peste toate. Minutele fără puls se împart la fel ca restul. */
export function peTrepte({ heart, bpm }: Pick<AntrenamentCeas, 'heart' | 'bpm'>, minute: number, margini: number[]): number[] | null {
  const puls = valori(heart);
  if (!puls.length && bpm) puls.push(bpm);
  if (!puls.length) return null;
  const trepte = Array<number>(margini.length + 1).fill(0);
  for (const v of puls) {
    const k = margini.findIndex((m) => v < m);
    trepte[k < 0 ? margini.length : k] += minute / puls.length;
  }
  return trepte;
}

/** Bucățile unei nopți, mutate cu `peste` minute și tăiate la marginile zilei. */
function peCadran(noapte: Noapte | null | undefined, peste: number): BucataSomn[] {
  if (!noapte || noapte.from === null || noapte.to === null) return [];
  const bucati: BucataSomn[] = noapte.stages.length ? noapte.stages : [[noapte.from, noapte.to, null]];
  return bucati.map(([de, la, faza]): BucataSomn => [Math.max(0, de + peste), Math.min(1440, la + peste), faza]).filter(([de, la]) => la > de);
}

export function zilele(date: Pick<DateCeas, 'days' | 'workouts'>, azi: string): Zi[] {
  const repere = reperele(date);
  const dupaZi = new Map(date.days.map((d) => [d.day, d]));
  const ziua = (i: number) => new Date(Date.parse(azi) - (AZI - i) * MS_ZI);
  const isoZi = (i: number) => ziua(i).toISOString().slice(0, 10);
  return Array.from({ length: ZILE_CEAS }, (_, i) => {
    const d = ziua(i), iso = isoZi(i), zi = dupaZi.get(iso);
    const antr = date.workouts.filter((a) => a.day === iso).map((a): Antrenament => {
      const minute = Math.max(1, Math.round(a.seconds / 60));
      return {
        id: a.id, i, nume: a.group ? 'Run + Lift' : numeSport(a.sport), fel: felul(a.sport), grup: a.group, start: a.start, secunde: a.seconds, minute,
        km: a.meters ? a.meters / 1000 : null, bpm: a.bpm, inima: a.heart, fisa: a.details ?? {},
        efort: repere && peTrepte(a, minute, [repere.usor, repere.greu]) as Efort | null,
      };
    });
    const efort: Efort = [0, 0, 0];
    for (const a of antr) a.efort?.forEach((v, k) => { efort[k] += v; });
    return {
      i, iso, w: d.getUTCDay(), nr: d.getUTCDate(), luna: d.getUTCMonth(),
      somn: zi?.sleep?.minutes ?? null, puls: zi?.resting ?? null, hrv: zi?.hrv ?? null,
      noapte: zi?.sleep ?? null,
      somnPeCadran: [...peCadran(zi?.sleep, 0), ...peCadran(dupaZi.get(isoZi(i + 1))?.sleep, 1440)],
      inima: zi?.heart ?? null, antr, minute: antr.reduce((s, a) => s + a.minute, 0), efort, cifre: zi?.stats ?? {},
    };
  });
}

/** Între ce valori stai de obicei: media celor 28 de zile dinainte, plus-minus abaterea lor. */
export const obisnuit = (zile: Zi[], metrica: Metrica, i: number) => intervalul(zile, (z) => z[metrica], i);
export function intervalul(zile: Zi[], din: (z: Zi) => number | null, i: number): [number, number] | null {
  const v = valori(zile.slice(Math.max(0, i - 28), i).map(din));
  if (v.length < MINIM_OBISNUIT) return null;
  const medie = v.reduce((a, b) => a + b, 0) / v.length;
  const abatere = Math.sqrt(v.reduce((a, b) => a + (b - medie) ** 2, 0) / v.length);
  return [Math.round(medie - abatere), Math.round(medie + abatere)];
}

/** -1 sub ce ai de obicei, 0 în interval, 1 peste; `null` când n-avem ce compara. */
export function fataDeObicei(zile: Zi[], metrica: Metrica, i: number): -1 | 0 | 1 | null {
  const banda = obisnuit(zile, metrica, i), v = zile[i][metrica];
  if (!banda || v === null) return null;
  return v < banda[0] ? -1 : v > banda[1] ? 1 : 0;
}

/** Între ce valori rămâne de obicei încărcarea pe 7 zile: 0,8–1,3 din media pe 6 săptămâni. */
export const bandaIncarcarii = ({ load42 }: CifreCeas): [number, number] | null => load42 ? [Math.round(load42 * 0.8), Math.round(load42 * 1.3)] : null;
/** -1 sub interval, 0 în el, 1 peste. */
export function fataDeBanda(cifre: CifreCeas): -1 | 0 | 1 | null {
  const banda = bandaIncarcarii(cifre);
  if (!banda || cifre.load7 === undefined) return null;
  return cifre.load7 < banda[0] ? -1 : cifre.load7 > banda[1] ? 1 : 0;
}

/** Indicele zilei de luni din săptămâna zilei `i`; poate fi înaintea primei zile. */
export const luneaDin = (zile: Zi[], i: number) => i - (zile[i].w + 6) % 7;
export const saptamanaDin = (zile: Zi[], i: number) => {
  const luni = luneaDin(zile, i);
  return zile.filter((z) => z.i >= luni && z.i < luni + 7);
};

/** Procente întregi care fac 100. Diferența de la rotunjire merge la partea cea mai mare. */
export function procente(parti: number[]): number[] {
  const total = parti.reduce((a, b) => a + b, 0);
  if (!total) return parti.map(() => 0);
  const pct = parti.map((v) => Math.round(v / total * 100));
  pct[parti.indexOf(Math.max(...parti))] += 100 - pct.reduce((a, b) => a + b, 0);
  return pct;
}

/** Capetele și treptele unei axe, rotunde, cu cel mult cinci linii. */
export function axa(v: number[], pas: number): { jos: number; sus: number; trepte: number[] } {
  const [min, max] = v.length ? [Math.min(...v), Math.max(...v)] : [0, pas];
  for (let p = pas; ; p *= 2) {
    const jos = Math.floor(min / p) * p, sus = Math.max(jos + p, Math.ceil(max / p) * p);
    if ((sus - jos) / p <= 4) return { jos, sus, trepte: Array.from({ length: (sus - jos) / p + 1 }, (_, k) => jos + k * p) };
  }
}

const oraFmt = new Intl.DateTimeFormat('en-GB', { timeZone: FUS, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
/** Ora de la Chișinău, cu zecimale: 16:30 e 16,5. */
export const oraLaChisinau = (ms: number) => {
  const [h, m] = oraFmt.format(ms).split(':').map(Number);
  return h + m / 60;
};

/** Unde să stea lupa când alegi o zi: ultima măsurătoare de azi, mijlocul antrenamentului sau trezirea. */
export function oraDePornire(zi: Zi, acum: number | null) {
  if (acum !== null) {
    const ultima = (zi.inima ?? []).reduce<number>((u, v, k) => v === null ? u : k, -1);
    return ultima < 0 ? acum : Math.min(acum, (ultima * 10 + 9) / 60);
  }
  const a = zi.antr[0];
  if (a) return (a.start + a.minute / 2) / 60;
  return Math.max(0, zi.noapte?.to ?? 12 * 60) / 60;
}

export type Clipa = { bpm: number | null; ce: string };
const FAZE = { light: 'somn ușor', deep: 'somn adânc', rem: 'somn REM', awake: 'treaz în pat' };

/** Ce se întâmpla la ora `h` din zi. */
export function clipa(zi: Zi, h: number): Clipa {
  const m = Math.min(1439, Math.floor(h * 60));
  const a = zi.antr.find((x) => m >= x.start && m < x.start + x.minute);
  const bpm = a?.inima?.[m - a.start] ?? zi.inima?.[Math.floor(m / 10)] ?? null;
  if (a) return { bpm, ce: a.nume };
  const somn = zi.somnPeCadran.find(([de, la]) => m >= de && m < la);
  if (somn) return { bpm, ce: somn[2] ? FAZE[somn[2]] : 'somn' };
  return { bpm, ce: bpm === null ? 'fără puls' : 'în timpul zilei' };
}
