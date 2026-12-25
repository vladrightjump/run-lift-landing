/**
 * Desenul pistei de pe homepage: un dreptunghi cu colțuri rotunde, parcurs în sensul acelor de
 * ceas de sus, din stânga. Fiecare zi stă la o șeptime de tur de cea dinainte.
 */
export type Pista = {
  latime: number; inaltime: number;
  /** De la marginea desenului până la mijlocul pistei. */
  margine: number;
  raza: number;
  /** Cât de lată e pista. */
  lat: number;
};
export const PISTA_LATA: Pista = { latime: 1176, inaltime: 612, margine: 60, raza: 246, lat: 88 };
export const PISTA_INALTA: Pista = { latime: 350, inaltime: 560, margine: 47, raza: 128, lat: 76 };

/** Un culoar paralel cu mijlocul pistei, cu `spre` unități mai înăuntru. */
export function culoar({ latime: w, inaltime: h, margine: m, raza: r }: Pista, spre = 0) {
  const c = m + r, i = m + spre, a = `A${r - spre} ${r - spre} 0 0 1 `;
  return `M${c} ${i}H${w - c}${a}${w - i} ${c}V${h - c}${a}${w - c} ${h - i}H${c}${a}${i} ${h - c}V${c}${a}${c} ${i}Z`;
}

const START = 0.0255;
const r2 = (x: number) => Math.round(x * 100) / 100;

/**
 * Locul zilei `i`: în procente din desen, pentru butonul ei, și cât din tur s-a parcurs până la ea
 * pe mijlocul pistei și pe culoarul alergătorului, care e mai scurt în curbe.
 */
export function locul({ latime: w, inaltime: h, margine: m, raza: r }: Pista, i: number, spre: number) {
  const drept = [w - 2 * (m + r), h - 2 * (m + r)], curba = (raza: number) => raza * Math.PI / 2;
  const bucati = (raza: number) => Array.from({ length: 8 }, (_, k) => k % 2 ? curba(raza) : drept[k / 2 % 2]);
  const afara = bucati(r), inauntru = bucati(r - spre), suma = (x: number[]) => x.reduce((a, b) => a + b, 0);
  let rest = (START + i / 7) * suma(afara), k = 0;
  while (rest > afara[k]) rest -= afara[k++];
  const u = rest / afara[k], colt = Math.floor(k / 2);
  // Un sfert de pistă, întors apoi în jurul centrului: latura de sus și curba din dreapta ei.
  const jumatati = [w / 2, h / 2], [a, b] = colt % 2 ? [jumatati[1], jumatati[0]] : jumatati;
  const unghi = u * Math.PI / 2;
  const [x, y] = k % 2 ? [a - m - r + Math.sin(unghi) * r, -(b - m - r) - Math.cos(unghi) * r] : [-(a - m - r) + rest, -(b - m)];
  const [px, py] = [[x, y], [-y, x], [-x, -y], [y, -x]][colt];
  return {
    x: r2((px + w / 2) / w * 100), y: r2((py + h / 2) / h * 100),
    tur: r2((START + i / 7) * 100),
    alergator: r2((suma(inauntru.slice(0, k)) + u * inauntru[k]) / suma(inauntru) * 100),
  };
}

/** Desenul din capul paginii: cinci culoare care intră din dreapta, întorc și ies pe sub fotografie. */
export const CULOARE_SUS = [68, 34, 0, -34, -68].map((s) =>
  `M1640 ${190 + s}H1220A${190 - s} ${190 - s} 0 0 0 1220 ${570 - s}H1390A${250 + s} ${250 + s} 0 0 1 1390 ${1070 + s}H-110`);
