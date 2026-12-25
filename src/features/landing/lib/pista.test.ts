import { expect, it } from 'vitest';
import { culoar, locul, PISTA_INALTA, PISTA_LATA } from './pista';

it('culoarul e un contur închis, cu semicercuri la capetele pistei late', () => {
  expect(culoar(PISTA_LATA)).toBe('M306 60H870A246 246 0 0 1 1116 306V306A246 246 0 0 1 870 552H306A246 246 0 0 1 60 306V306A246 246 0 0 1 306 60Z');
  expect(culoar(PISTA_LATA, 50)).toContain('M306 110H870A196 196');
});

it('zilele se așază pe rând, în sensul acelor de ceas, la aceeași distanță', () => {
  const zile = [0, 1, 2, 3, 4, 5, 6].map((i) => locul(PISTA_LATA, i, 50));
  const jumatate = 60 / 612 * 100;
  expect([zile[0].y, zile[1].y].map(Math.round)).toEqual([jumatate, jumatate].map(Math.round));
  expect(zile[1].x).toBeGreaterThan(zile[0].x);
  expect(zile[2].x).toBeGreaterThan(90);
  expect(Math.round(zile[4].y)).toBe(Math.round(100 - jumatate));
  expect(zile[6].x).toBeLessThan(10);
  zile.slice(1).forEach((z, i) => expect(z.tur - zile[i].tur).toBeCloseTo(100 / 7, 1));
});

it('fiecare zi cade chiar pe mijlocul pistei, și pe cea înaltă', () => {
  for (const pista of [PISTA_LATA, PISTA_INALTA]) for (let i = 0; i < 7; i++) {
    const { latime: w, inaltime: h, margine, raza } = pista, { x, y, alergator } = locul(pista, i, 20);
    // Distanța până la marginea dreptunghiului rotunjit din mijlocul pistei e zero.
    const qx = Math.abs(x / 100 * w - w / 2) - (w / 2 - margine - raza), qy = Math.abs(y / 100 * h - h / 2) - (h / 2 - margine - raza);
    expect(Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - raza).toBeCloseTo(0, 0);
    expect(alergator).toBeGreaterThan(0);
    expect(alergator).toBeLessThan(100);
  }
});
