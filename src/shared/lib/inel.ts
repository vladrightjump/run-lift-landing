/**
 * Desenul unui cadran rotund, cu începutul sus. Un tur are 24 de unități, ca orele unei zile;
 * mărimile sunt în unitățile desenului: 420 × 420, cu centrul în 0.
 */
export const LATURA = 420;
const r1 = (x: number) => Math.round(x * 10) / 10;
export const punct = (raza: number, h: number): [number, number] => {
  const a = h / 24 * Math.PI * 2;
  return [r1(Math.sin(a) * raza), r1(-Math.cos(a) * raza)];
};
/** Unde stă un punct din desen peste cadran, pentru elementele așezate în procente. */
export const peCadran = ([x, y]: [number, number]) => ({ left: `${(x + LATURA / 2) / LATURA * 100}%`, top: `${(y + LATURA / 2) / LATURA * 100}%` });

/** O felie de inel între două ore, cu un mic spațiu la capete. */
export function felie(r0: number, r2: number, de: number, la: number) {
  const g = Math.min(0.04, (la - de) / 6), mare = la - de > 12 ? 1 : 0;
  return `M${punct(r2, de + g)}A${r2} ${r2} 0 ${mare} 1 ${punct(r2, la - g)}L${punct(r0, la - g)}A${r0} ${r0} 0 ${mare} 0 ${punct(r0, de + g)}Z`;
}
export const liniute = (cate: number, r0: number, r2: number) =>
  Array.from({ length: cate }, (_, i) => `M${punct(r0, i * 24 / cate)}L${punct(r2, i * 24 / cate)}`).join('');

/** Ora de sub deget, sau `null` în mijloc, unde stă cifra. `x` și `y` pornesc din centru, `latime` e a cadranului. */
export function oraDinPunct(x: number, y: number, latime: number) {
  if (Math.hypot(x, y) < latime * 0.3) return null;
  const h = Math.atan2(x, -y) / (Math.PI * 2) * 24;
  return h < 0 ? h + 24 : h;
}
