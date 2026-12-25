import type { Zi } from './zile';

/** Cadranul de 24 de ore, cu miezul nopții sus. Toate mărimile sunt în unitățile desenului: 420 × 420. */
export const LATURA = 420;
const r1 = (x: number) => Math.round(x * 10) / 10;
export const punct = (raza: number, h: number): [number, number] => {
  const a = h / 24 * Math.PI * 2;
  return [r1(Math.sin(a) * raza), r1(-Math.cos(a) * raza)];
};
/** Pulsul stă pe un inel: 42 de bătăi înăuntru, 170 în afară. */
export const razaPuls = (bpm: number) => 88 + Math.max(0, Math.min(1, (bpm - 42) / 128)) * 50;

/** O felie de inel între două ore, cu un mic spațiu la capete. */
function felie(r0: number, r2: number, de: number, la: number) {
  const g = Math.min(0.04, (la - de) / 6), mare = la - de > 12 ? 1 : 0;
  return `M${punct(r2, de + g)}A${r2} ${r2} 0 ${mare} 1 ${punct(r2, la - g)}L${punct(r0, la - g)}A${r0} ${r0} 0 ${mare} 0 ${punct(r0, de + g)}Z`;
}
const liniute = (cate: number, r0: number, r2: number) =>
  Array.from({ length: cate }, (_, i) => `M${punct(r0, i * 24 / cate)}L${punct(r2, i * 24 / cate)}`).join('');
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

/** Ora de sub deget, sau `null` în mijloc, unde stă cifra. `x` și `y` pornesc din centru, `latime` e a cadranului. */
export function oraDinPunct(x: number, y: number, latime: number) {
  if (Math.hypot(x, y) < latime * 0.3) return null;
  const h = Math.atan2(x, -y) / (Math.PI * 2) * 24;
  return h < 0 ? h + 24 : h;
}
/** Azi lupa nu trece în viitor: se oprește la capătul mai apropiat. */
export const opresteLa = (h: number, acum: number) => h <= acum ? h : h > (acum + 24) / 2 ? 0 : acum;
