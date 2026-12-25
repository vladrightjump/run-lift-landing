import { felie, liniute, punct } from '../../../shared/lib/inel';
import type { Zi } from './zile';

/** Pulsul stă pe un inel: 42 de bătăi înăuntru, 170 în afară. */
export const razaPuls = (bpm: number) => 88 + Math.max(0, Math.min(1, (bpm - 42) / 128)) * 50;

export const LINIUTE = liniute(96, 184, 188);
export const LINIUTE_MARI = liniute(8, 181, 190);

/** Desenele zilei. Un gol în puls rămâne gol: linia nu trece peste orele în care ceasul n-a fost purtat. */
export function cadran(zi: Zi) {
  const faza = (nume: string | null, r2: number) => zi.somnPeCadran.filter(([, , f]) => f === nume).map(([de, la]) => felie(150, r2, de / 60, la / 60)).join('');
  const antr = (grup: boolean) => zi.antr.filter((a) => a.grup === grup).map((a) => felie(146, 174, a.start / 60, (a.start + a.minute) / 60)).join('');
  const bucati: { bpm: number; h: number }[][] = [];
  let inainte = -2;
  zi.inima?.forEach((bpm, i) => {
    if (bpm === null) return;
    if (i !== inainte + 1) bucati.push([]);
    bucati[bucati.length - 1].push({ bpm, h: (i + 0.5) / 6 });
    inainte = i;
  });
  const drum = (b: { bpm: number; h: number }[]) => b.map(({ bpm, h }) => punct(razaPuls(bpm), h)).join('L');
  return {
    usor: faza('light', 162) + faza(null, 162), rem: faza('rem', 168), adanc: faza('deep', 174),
    grup: antr(true), alte: antr(false),
    inima: bucati.map((b) => 'M' + drum(b) + (b.length === 1 ? 'l0 .1' : '')).join(''),
    plin: bucati.map((b) => {
      const [de, la] = [b[0].h, b[b.length - 1].h];
      return `M${drum(b)}L${punct(88, la)}A88 88 0 ${la - de > 12 ? 1 : 0} 0 ${punct(88, de)}Z`;
    }).join(''),
  };
}

/** Azi lupa nu trece în viitor: se oprește la capătul mai apropiat. */
export const opresteLa = (h: number, acum: number) => h <= acum ? h : h > (acum + 24) / 2 ? 0 : acum;
