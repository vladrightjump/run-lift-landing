import { dinCalendar } from './formatare';
import { luni, peLuni, progres, type Zi } from './prezente';
import { cheiaRegulii, type Fel, type Regula, type Reguli } from './reguliRealizari';
import { mutaLuni, mutaZile } from './zile';

/**
 * Realizările unui om, calculate din antrenamentele ținute, ca restul cifrelor. Se văd doar în
 * contul lui și la organizatori, în profilul membrului; nu se anunță nicăieri. Ce se dă și cu ce
 * texte vine din regulile alese în admin.
 */

/** Cât timp e o realizare destul de nouă pentru felicitare. O lună întreagă, plus câteva zile. */
const PROASPATA_ZILE = 35;

export interface Realizare {
  /** Unic pentru fiecare dată când se obține: luna întreagă și totalul pe an se repetă. */
  id: string;
  nume: string;
  /** Propoziția din felicitare. */
  urare: string;
  /** Ce scrie în mijlocul insignei. */
  semn: string;
  facut: number;
  din: number;
  /** Inelul are câte o bucată pentru fiecare săptămână, lună sau antrenament. */
  bucati: boolean;
  /** Cât s-a făcut, în cuvinte, la cele încă în lucru. */
  pana?: string;
}
/** `data` e ziua în care a fost obținută, iar `regula` cheia regulii care a dat-o. */
export type Obtinuta = Realizare & { data: string; regula: string };

const deCate = (n: number, ce: string) => `${n}${n < 20 ? '' : ' de'} ${ce}`;
const numeLuna = dinCalendar({ month: 'long' });

/** Textele scrise singure. `{luna}` și `{an}` se înlocuiesc la fel ca în cele ale organizatorului. */
const AUTOMAT: Record<Fel, (prag: number) => { nume: string; urare: string }> = {
  total: (n) => n === 1 ? { nume: 'Primul antrenament', urare: 'Ai venit la primul tău antrenament.' }
    : { nume: deCate(n, 'antrenamente'), urare: `Ai ajuns la ${deCate(n, 'antrenamente')}.` },
  serie: (n) => ({ nume: deCate(n, 'săptămâni la rând'), urare: `Ai venit ${deCate(n, 'săptămâni la rând')}.` }),
  luna: () => ({ nume: 'Toată luna {luna}', urare: 'Ai venit la toate antrenamentele din {luna}.' }),
  luni: (n) => ({ nume: deCate(n, 'luni întregi'), urare: `Ai venit la toate antrenamentele în ${deCate(n, 'luni')}.` }),
  an: (n) => ({ nume: `${deCate(n, 'antrenamente')} în {an}`, urare: `Ai ajuns la ${deCate(n, 'antrenamente')} în {an}.` }),
};

/** Insigna unei reguli, întreagă. `zi` spune luna și anul; `cate`, câte antrenamente a avut luna. */
export function insignaRegulii(regula: Regula, zi: string, cate = regula.prag): Realizare {
  const { fel, prag } = regula;
  const luna = numeLuna(zi.slice(0, 7) + '-01');
  const an = zi.slice(0, 4);
  const automat = AUTOMAT[fel](prag);
  const text = (camp: 'nume' | 'urare') => (regula[camp] || automat[camp]).replaceAll('{luna}', luna).replaceAll('{an}', an);
  return {
    id: fel === 'luna' ? `luna:${zi.slice(0, 7)}` : fel === 'an' ? `an:${an}:${prag}` : `${fel}:${prag}`,
    nume: text('nume'), urare: text('urare'),
    semn: fel === 'luna' ? luna.slice(0, 3) : String(prag),
    facut: cate, din: cate, bucati: fel !== 'total' && fel !== 'an',
  };
}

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

/** Cele obținute, cea mai nouă întâi, și ce urmează: cel mult una de fiecare fel. */
export function realizari(zile: Zi[], azi: string, reguli: Reguli): { obtinute: Obtinuta[]; urmeaza: Realizare[] } {
  const pornite = reguli.lista.filter((r) => r.activa).sort((a, b) => a.prag - b.prag);
  const venite = zile.filter((z) => z.came).map((z) => z.date).sort();
  const serii = zileleSeriei(zile);
  // O lună cu prea puține antrenamente nu se pune: ar fi doar o săptămână bună.
  const minim = reguli.lista.find((r) => r.fel === 'luna')?.prag ?? 1;
  const lunaDeAcum = azi.slice(0, 7);
  const venitLaToate = peLuni(zile, Infinity).filter((l) => l.venite === l.zile.length).reverse();
  const intregi = venitLaToate.filter((l) => l.luna < lunaDeAcum && l.zile.length >= minim)
    .map((l) => ({ cate: l.zile.length, prima: l.luna + '-01', data: mutaLuni(l.luna + '-01', 1) }));
  const ani = new Map<string, string[]>();
  for (const z of venite) ani.set(z.slice(0, 4), [...(ani.get(z.slice(0, 4)) ?? []), z]);

  const obtinute = pornite.flatMap((r): Obtinuta[] => {
    const da = (data: string | undefined, zi = data, cate = r.prag) =>
      data && zi ? [{ ...insignaRegulii(r, zi, cate), data, regula: cheiaRegulii(r) }] : [];
    switch (r.fel) {
      case 'total': return da(venite[r.prag - 1]);
      case 'serie': return da(serii.get(r.prag));
      case 'luni': return da(intregi[r.prag - 1]?.data);
      case 'luna': return intregi.flatMap((l) => da(l.data, l.prima, l.cate));
      case 'an': return [...ani.values()].flatMap((zileAn) => da(zileAn[r.prag - 1]));
    }
  });

  const facute: Record<Exclude<Fel, 'luna'>, number> = {
    total: venite.length, serie: progres(zile, azi).serie, luni: intregi.length, an: ani.get(azi.slice(0, 4))?.length ?? 0,
  };
  const urmatoarea = (fel: Exclude<Fel, 'luna'>): Realizare[] => {
    const r = pornite.find((x) => x.fel === fel && (fel === 'serie' ? !serii.has(x.prag) : x.prag > facute[fel]));
    return r ? [{ ...insignaRegulii(r, azi), facut: facute[fel], pana: `${facute[fel]} din ${r.prag}` }] : [];
  };
  const regulaLunii = pornite.find((r) => r.fel === 'luna');
  const cateAcum = venitLaToate.find((l) => l.luna === lunaDeAcum)?.zile.length;
  return {
    obtinute: obtinute.sort((a, b) => b.data.localeCompare(a.data) || FELURI.indexOf(felul(a)) - FELURI.indexOf(felul(b)) || b.din - a.din),
    urmeaza: [
      // Luna de acum, cu toate antrenamentele de până azi. Bucata goală e restul lunii.
      ...(regulaLunii && cateAcum ? [{ ...insignaRegulii(regulaLunii, azi, cateAcum), din: cateAcum + 1, pana: `${cateAcum} din ${cateAcum} până acum` }] : []),
      ...(['total', 'serie', 'luni', 'an'] as const).flatMap(urmatoarea),
    ],
  };
}
/** Ordinea celor obținute în aceeași zi. */
const FELURI: Fel[] = ['luna', 'luni', 'total', 'an', 'serie'];
const felul = (r: Obtinuta) => r.regula.split(':')[0] as Fel;

/** Cele de felicitat: obținute de curând și neînchise încă. `inchise` sunt `id`-urile lor. */
export function proaspete(obtinute: Obtinuta[], azi: string, inchise: string[] = []): Obtinuta[] {
  const deLa = mutaZile(azi, -PROASPATA_ZILE);
  return obtinute.filter((r) => r.data >= deLa && !inchise.includes(r.id));
}
