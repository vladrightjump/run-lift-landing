import { describe, expect, it } from 'vitest';
import { dateCeas, ziCeas } from '../../../../tests/support/builders/ceas';
import type { AntrenamentCeas } from '../data/api';
import { alergarile, MASURI, mediaDinainte, saptamanile, schimbarea, suma, trece, ultimaCu } from './performanta';
import { durata, mii, numeRecuperare, numeStres, ritm, sfatulDeAzi, stareaDeStart, titlulZilei } from './text';
import { AZI, bandaIncarcarii, fataDeBanda, peTrepte, reperele, zilele, type Zi } from './zile';

const AZI_ISO = '2026-10-07';
const antr = (day: string, rest: Partial<AntrenamentCeas> = {}): AntrenamentCeas =>
  ({ id: day, day, start: 600, sport: 100, seconds: 3000, meters: 10_000, bpm: 150, heart: null, group: false, details: null, ...rest });
const cu = (workouts: AntrenamentCeas[], days = [ziCeas(AZI_ISO)]) => zilele({ days, workouts }, AZI_ISO);

describe('săptămânile', () => {
  it('sunt douăsprezece, de luni, oricare ar fi ziua de azi', () => {
    for (const azi of ['2026-10-05', AZI_ISO, '2026-10-11']) {
      const sapt = saptamanile(zilele(dateCeas(azi), azi));
      expect(sapt).toHaveLength(12);
      expect(sapt.every((s) => s.zile[0].w === 1)).toBe(true);
      expect(sapt.at(-1)!.zile.at(-1)!.iso).toBe(azi);
      expect(sapt.slice(0, -1).every((s) => s.zile.length === 7)).toBe(true);
    }
  });

  it('o valoare netrimisă rămâne necunoscută, iar o săptămână fără antrenamente e zero', () => {
    const sapt = saptamanile(cu([antr(AZI_ISO), antr('2026-10-06', { id: 'sala', sport: 402, meters: null }), antr('2026-09-29', { details: { kcal: 700 } })]));
    const acum = sapt[11].antr;
    expect([suma(acum, MASURI.calorii), suma(acum, MASURI.km), suma(sapt[10].antr, MASURI.calorii), suma([], MASURI.calorii)]).toEqual([null, 10, 700, 0]);
    expect([mediaDinainte(sapt, 11, MASURI.calorii), mediaDinainte(sapt, 3, MASURI.calorii)]).toEqual([175, null]);
  });
});

describe('zonele', () => {
  it('pornesc de la ultimul puls de prag; fără el, de la maximul văzut', () => {
    const date = { days: [ziCeas('2026-10-01', { stats: { threshold: 160 } }), ziCeas('2026-10-04', { stats: { threshold: 170 } }), ziCeas(AZI_ISO)], workouts: [] };
    expect(reperele(date)).toEqual({ prag: 170, maxim: null, usor: 153, greu: 162, zone: [145, 153, 162, 170] });
    expect(reperele({ days: [], workouts: [] })).toBeNull();
    const inima = { heart: [180] };
    expect(reperele({ days: [], workouts: [antr('1', inima), antr('2', inima), antr('3', inima)] })).toEqual({ prag: null, maxim: 180, usor: 141, greu: 159, zone: null });
  });

  it('împart minutele după puls, inclusiv pe margine', () => {
    expect(peTrepte({ heart: [144, 145, null, 169, 170], bpm: null }, 40, [145, 153, 162, 170])).toEqual([10, 10, 0, 10, 10]);
    expect(peTrepte({ heart: null, bpm: 150 }, 30, [145, 153])).toEqual([0, 30, 0]);
    expect(peTrepte({ heart: [null], bpm: null }, 30, [145])).toBeNull();
  });
});

describe('forma', () => {
  it('compară cu acum patru săptămâni numai când există o valoare de atunci', () => {
    const zile = cu([], [ziCeas('2026-09-01', { stats: { pace: 300 } }), ziCeas('2026-10-04', { stats: { pace: 290, level: 70 } }), ziCeas(AZI_ISO)]);
    expect([schimbarea(zile, 'pace'), schimbarea(zile, 'level'), schimbarea(zile, 'vo2max')]).toEqual([{ acum: 290, atunci: 300 }, { acum: 70, atunci: null }, null]);
    expect(ultimaCu(zile, 'pace', AZI - 10)?.iso).toBe('2026-09-01');
  });

  it('numără ca alergări doar pe cele de cel puțin un kilometru', () => {
    const zile = cu([antr(AZI_ISO), antr('2026-10-05', { meters: 900 }), antr('2026-10-04', { sport: 1200 }), antr('2026-10-03', { sport: 101, meters: 5000, seconds: 1500 })]);
    expect(alergarile(zile).map((a) => [a.nume, a.ritm])).toEqual([['Alergare pe bandă', 300], ['Alergare', 300]]);
    const [grup, solo] = cu([antr(AZI_ISO, { group: true }), antr('2026-10-06')]).slice(-2).flatMap((z) => z.antr).reverse();
    expect([trece(grup, 'grup'), trece(grup, 'alergare'), trece(solo, 'alergare'), trece(solo, 'grup'), trece(solo, 'toate')]).toEqual([true, false, true, false, true]);
  });
});

describe('încărcarea și recuperarea în textele zilei', () => {
  const azi = (cifre: Zi['cifre']) => cu([]).map((z) => z.i === AZI ? { ...z, cifre } : z);

  it('banda e 0,8–1,3 din media pe șase săptămâni', () => {
    expect(bandaIncarcarii({ load42: 100 })).toEqual([80, 130]);
    expect([79, 80, 130, 131].map((load7) => fataDeBanda({ load7, load42: 100 }))).toEqual([-1, 0, 0, 1]);
    expect([fataDeBanda({ load7: 50 }), fataDeBanda({ load42: 50 }), bandaIncarcarii({})]).toEqual([null, null, null]);
  });

  it('dau titlul zilei și starea propusă și fără somn', () => {
    const titlu = (cifre: Zi['cifre']) => [titlulZilei(azi(cifre), AZI, true).titlu, stareaDeStart(azi(cifre), AZI)];
    expect(titlu({ load7: 60, load42: 100, recovery: 95 })).toEqual(['Ai loc pentru mai mult', 1]);
    expect(titlu({ load7: 100, load42: 100, recovery: 60 })).toEqual(['Ești în ritmul tău', 1]);
    expect(titlu({ load7: 140, load42: 100, recovery: 95 })).toEqual(['Ai încărcat mai mult ca de obicei', 1]);
    expect(titlu({ load7: 140, load42: 100, recovery: 60 })).toEqual(['O zi bună pentru ceva ușor', 0]);
    expect(titlu({ load7: 100, load42: 100, recovery: 15 })).toEqual(['O zi bună pentru ceva ușor', 0]);
    expect(titlulZilei(azi({ load7: 100, load42: 100, recovery: 95 }), AZI, true).rezumat).toBe('Recuperare 95%, încărcare 100 pe 7 zile, obișnuit 80–130.');
    expect(sfatulDeAzi(azi({}), 1, [], 10, 153).motiv).toBe('Ține pulsul sub 153, adică un ritm la care poți vorbi.');
  });

  it('treptele au numele date de COROS', () => {
    expect([19, 20, 69, 70, 89, 90].map(numeRecuperare)).toEqual(['epuizat', 'obosit', 'obosit', 'normal', 'normal', 'odihnit']);
    expect([25, 26, 50, 51, 75, 76].map(numeStres)).toEqual(['în repaus', 'mic', 'mic', 'mediu', 'mediu', 'mare']);
  });
});

it('scrie cronometrul, ritmul și miile', () => {
  expect([durata(59.6), durata(296), durata(3600), durata(13_020), ritm(262.4), mii(1188)]).toEqual(['1:00', '4:56', '1:00:00', '3:37:00', '4:22 /km', '1.188']);
});
