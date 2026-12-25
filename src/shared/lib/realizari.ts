import { dinCalendar } from './formatare';
import { luni, peLuni, progres, type Zi } from './prezente';
import { mutaLuni, mutaZile } from './zile';

/**
 * Realizările unui om, calculate din antrenamentele ținute, ca restul cifrelor. Se văd doar în
 * contul lui și la organizatori, în profilul membrului; nu se anunță nicăieri.
 */
const TOTALURI = [1, 10, 25, 50, 75, 100, 150, 200];
const SERII = [4, 12, 26];
/** O lună cu mai puține antrenamente nu dă insignă: ar fi doar o săptămână bună. */
const MINIM_LUNA = 4;
/** Cât timp e o realizare destul de nouă pentru felicitare. O lună întreagă, plus câteva zile. */
const PROASPATA_ZILE = 35;

export interface Realizare {
  id: string;
  nume: string;
  /** Propoziția din felicitare. */
  urare: string;
  /** Ce scrie în mijlocul insignei. */
  semn: string;
  facut: number;
  din: number;
  /** Inelul are câte o bucată pentru fiecare săptămână sau antrenament. */
  bucati: boolean;
  /** Cât s-a făcut, în cuvinte, la cele încă în lucru. */
  pana?: string;
}
/** `data` e ziua în care a fost obținută. */
export type Obtinuta = Realizare & { data: string };

const deCate = (n: number, ce: string) => `${n}${n < 20 ? '' : ' de'} ${ce}`;
const total = (prag: number): Realizare =>
  ({ id: `total:${prag}`, nume: prag === 1 ? 'Primul antrenament' : deCate(prag, 'antrenamente'), urare: prag === 1 ? 'Ai venit la primul tău antrenament.' : `Ai ajuns la ${deCate(prag, 'antrenamente')}.`, semn: String(prag), facut: prag, din: prag, bucati: false });
const serie = (prag: number): Realizare =>
  ({ id: `serie:${prag}`, nume: deCate(prag, 'săptămâni la rând'), urare: `Ai venit ${deCate(prag, 'săptămâni la rând')}.`, semn: String(prag), facut: prag, din: prag, bucati: true });
const numeLuna = dinCalendar({ month: 'long' });
const lunaIntreaga = (luna: string, cate: number): Realizare =>
  ({ id: `luna:${luna}`, nume: `Toată luna ${numeLuna(luna + '-01')}`, urare: `Ai venit la toate antrenamentele din ${numeLuna(luna + '-01')}.`, semn: numeLuna(luna + '-01').slice(0, 3), facut: cate, din: cate, bucati: true });
const inLucru = (r: Realizare, facut: number): Realizare => ({ ...r, facut, pana: `${facut} din ${r.din}` });

/** Luna de acum, cu toate antrenamentele de până azi. Bucata goală e restul lunii. */
const restulLunii = (luna: string, cate: number): Realizare =>
  ({ ...lunaIntreaga(luna, cate), din: cate + 1, pana: `${cate} din ${cate} până acum` });

/** Ziua în care seria de săptămâni a ajuns prima dată la fiecare lungime. */
function zileleSeriei(zile: Zi[]): Map<number, string> {
  const saptamani = new Map<string, string | undefined>();
  for (const z of zile) saptamani.set(luni(z.date), saptamani.get(luni(z.date)) ?? (z.came ? z.date : undefined));
  const prima = new Map<number, string>();
  let lungime = 0;
  for (const [, venit] of [...saptamani].sort(([a], [b]) => a.localeCompare(b))) {
    lungime = venit ? lungime + 1 : 0;
    if (venit && !prima.has(lungime)) prima.set(lungime, venit);
  }
  return prima;
}

/** Cele obținute, cea mai nouă întâi, și ce urmează: cel mult un total, o serie și luna de acum. */
export function realizari(zile: Zi[], azi: string): { obtinute: Obtinuta[]; urmeaza: Realizare[] } {
  const cifre = progres(zile, azi);
  const venite = zile.filter((z) => z.came).map((z) => z.date).sort();
  const serii = zileleSeriei(zile);
  const toateLunile = peLuni(zile, Infinity).filter((l) => l.venite === l.zile.length);

  const obtinute = [
    ...toateLunile.filter((l) => l.luna < azi.slice(0, 7) && l.zile.length >= MINIM_LUNA)
      .map((l) => ({ ...lunaIntreaga(l.luna, l.zile.length), data: mutaLuni(l.luna + '-01', 1) })),
    ...TOTALURI.filter((n) => venite.length >= n).reverse().map((n) => ({ ...total(n), data: venite[n - 1] })),
    ...SERII.filter((n) => serii.has(n)).reverse().map((n) => ({ ...serie(n), data: serii.get(n)! })),
  ].sort((a, b) => b.data.localeCompare(a.data));

  const totalul = TOTALURI.find((n) => n > venite.length);
  const seria = SERII.find((n) => !serii.has(n));
  const lunaDeAcum = toateLunile.find((l) => l.luna === azi.slice(0, 7));
  return {
    obtinute,
    urmeaza: [
      ...(lunaDeAcum ? [restulLunii(lunaDeAcum.luna, lunaDeAcum.zile.length)] : []),
      ...(totalul ? [inLucru(total(totalul), venite.length)] : []),
      ...(seria ? [inLucru(serie(seria), cifre.serie)] : []),
    ],
  };
}

/** Cele de felicitat: obținute de curând și neînchise încă. `inchise` sunt `id`-urile lor. */
export function proaspete(obtinute: Obtinuta[], azi: string, inchise: string[] = []): Obtinuta[] {
  const deLa = mutaZile(azi, -PROASPATA_ZILE);
  return obtinute.filter((r) => r.data >= deLa && !inchise.includes(r.id));
}
