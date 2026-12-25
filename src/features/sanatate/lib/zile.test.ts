import { describe, expect, it } from 'vitest';
import type { Training } from '../../../shared/lib/member';
import { dateCeas, ziCeas } from '../../../../tests/support/builders/ceas';
import { cadran, opresteLa, oraDinPunct, punct } from './cadran';
import { sfatulDeAzi, sfatulZilei, minute, stareaDeStart, titlulZilei } from './text';
import { axa, AZI, clipa, fataDeObicei, obisnuit, oraDePornire, procente, pulsMaxim, saptamanaDin, zilele, type Zi } from './zile';

const AZI_ISO = '2026-10-07';
const acum = (h: number) => (zile: Zi[], stare = 1, urm: Training[] = []) => sfatulDeAzi(zile, stare, urm, h);
const urmator = (date: string, starts_at = '19:00:00') => ({ date, starts_at, status: 'scheduled' }) as Training;
const goale = zilele({ days: [], workouts: [] }, AZI_ISO);

describe('zilele de la ceas', () => {
  const date = dateCeas(AZI_ISO);
  const zile = zilele(date, AZI_ISO);

  it('sunt 90, ultima e azi, iar săptămâna începe luni', () => {
    expect([zile.length, zile[AZI].iso, zile[0].iso, zile[AZI].w]).toEqual([90, AZI_ISO, '2026-07-10', 3]);
    expect(saptamanaDin(zile, AZI).map((z) => z.iso)).toEqual(['2026-10-05', '2026-10-06', '2026-10-07']);
    // Luna schimbă ora în octombrie; zilele rămân una câte una.
    expect(zilele({ days: [], workouts: [] }, '2026-10-27').slice(-3).map((z) => z.nr)).toEqual([25, 26, 27]);
  });

  it('„de obicei” cere șapte valori din ultimele 28 de zile, iar o zi lipsă nu contează ca zero', () => {
    const doar = (n: number) => zilele({ workouts: [], days: Array.from({ length: n }, (_, k) =>
      ziCeas(new Date(Date.parse(AZI_ISO) - (k + 1) * 86_400_000).toISOString().slice(0, 10), { hrv: k % 2 ? 58 : 62 })) }, AZI_ISO);
    expect(obisnuit(doar(6), 'hrv', AZI)).toBeNull();
    expect(obisnuit(doar(8), 'hrv', AZI)).toEqual([58, 62]);
    expect(fataDeObicei(doar(8), 'hrv', AZI)).toBeNull();
    const cuAzi = doar(8).map((z) => z.i === AZI ? { ...z, hrv: 70 } : z);
    expect([fataDeObicei(cuAzi, 'hrv', AZI), fataDeObicei(cuAzi.map((z) => z.i === AZI ? { ...z, hrv: 57 } : z), 'hrv', AZI)]).toEqual([1, -1]);
  });

  it('împarte efortul după pulsul maxim al omului și tace sub trei antrenamente', () => {
    const inima = (v: number) => ({ heart: Array(10).fill(v) as number[] });
    expect(pulsMaxim([inima(180), inima(150)])).toBeNull();
    expect(pulsMaxim([inima(180), inima(150), inima(120)])).toBe(180);
    const cu = (n: number) => zilele({ days: [], workouts: Array.from({ length: n }, (_, k) =>
      ({ id: String(k), day: AZI_ISO, start: 600 + k * 60, sport: 100, seconds: 600, meters: null, bpm: null, group: false, heart: [100, 100, 150, 180], details: null })) }, AZI_ISO)[AZI];
    expect(cu(2).efort).toEqual([0, 0, 0]);
    expect(cu(3).efort).toEqual([15, 7.5, 7.5]);
    expect(procente([15, 7.5, 7.5])).toEqual([50, 25, 25]);
    expect(procente([1, 1, 1])).toEqual([34, 33, 33]);
    expect(procente([0, 0, 0])).toEqual([0, 0, 0]);
  });

  it('axa are trepte rotunde și cel mult cinci linii', () => {
    expect(axa([381, 502], 60)).toEqual({ jos: 360, sus: 540, trepte: [360, 420, 480, 540] });
    expect(axa([30, 250], 10).trepte.length).toBeLessThanOrEqual(5);
    expect(axa([50], 5)).toMatchObject({ jos: 50, sus: 55 });
    expect(axa([], 5).trepte).toEqual([0, 5]);
  });
});

describe('cadranul', () => {
  const noapte = { minutes: 420, deep: 20, light: 55, rem: 25, awake: 5, from: -40, to: 390, stages: [[-40, 30, 'light'], [30, 90, 'deep'], [90, 390, 'rem']] as [number, number, 'light'][] };
  const zile = zilele({
    days: [ziCeas('2026-10-06', { heart: Array(144).fill(55) as number[] }), ziCeas(AZI_ISO, { sleep: noapte })],
    workouts: [{ id: '1', day: '2026-10-06', start: 600, sport: 100, seconds: 1800, meters: 5000, bpm: 140, heart: [130, null], group: false, details: null }],
  }, AZI_ISO);
  const [ieri, azi] = zile.slice(-2);

  it('pune fiecare bucată de somn în ziua ei', () => {
    expect(azi.somnPeCadran).toEqual([[0, 30, 'light'], [30, 90, 'deep'], [90, 390, 'rem']]);
    expect(ieri.somnPeCadran).toEqual([[1400, 1440, 'light']]);
    expect([clipa(azi, 1).ce, clipa(ieri, 23.5).ce, clipa(azi, 12).ce]).toEqual(['somn adânc', 'somn ușor', 'fără puls']);
  });

  it('la antrenament citește minutul, iar unde lipsește, media pe zece minute', () => {
    expect([clipa(ieri, 10), clipa(ieri, 10 + 1.5 / 60), clipa(ieri, 9)]).toEqual([
      { bpm: 130, ce: 'Alergare' }, { bpm: 55, ce: 'Alergare' }, { bpm: 55, ce: 'în timpul zilei' }]);
  });

  it('lasă gol unde ceasul n-a fost purtat', () => {
    const inima = Array(144).fill(null) as (number | null)[];
    inima[10] = 60; inima[11] = 62; inima[50] = 70;
    const desen = cadran({ ...azi, inima });
    expect(desen.inima.match(/M/g)).toHaveLength(2);
    expect(desen.inima + desen.plin + desen.usor + desen.adanc).not.toMatch(/NaN|undefined/);
    expect(cadran(goale[0])).toMatchObject({ inima: '', plin: '', usor: '', grup: '' });
  });

  it('pornește de la ultima măsurătoare, de la antrenament sau de la trezire', () => {
    expect(oraDePornire(ieri, null)).toBe(10.25);
    expect(oraDePornire(azi, null)).toBe(6.5);
    expect(oraDePornire(azi, 9)).toBe(9);
    const inima = Array(144).fill(null) as (number | null)[]; inima[30] = 60;
    expect(oraDePornire({ ...azi, inima }, 16)).toBeCloseTo(5.15);
    expect(oraDePornire(goale[0], null)).toBe(12);
  });

  it('citește ora de sub deget și nu trece în viitor', () => {
    expect([oraDinPunct(0, -100, 200), oraDinPunct(100, 0, 200), oraDinPunct(-100, 0, 200), oraDinPunct(10, 10, 200)]).toEqual([0, 6, 18, null]);
    expect([opresteLa(9, 12), opresteLa(14, 12), opresteLa(23, 12)]).toEqual([9, 12, 0]);
    expect(punct(100, 3)).toEqual([70.7, -70.7]);
  });
});

describe('textele zilei', () => {
  const zile = zilele(dateCeas(AZI_ISO), AZI_ISO);
  const cu = (rest: Partial<Zi>) => zile.map((z) => z.i === AZI ? { ...z, antr: [], ...rest } : z);

  it('titlul urmează valorile, iar două semne de oboseală cer o zi ușoară', () => {
    const [jos, sus] = obisnuit(zile, 'somn', AZI)!;
    const bine = { somn: Math.round((jos + sus) / 2), puls: obisnuit(zile, 'puls', AZI)![0], hrv: obisnuit(zile, 'hrv', AZI)![1] };
    expect(titlulZilei(cu(bine), AZI, true).titlu).toBe('Ești în ritmul tău');
    expect(titlulZilei(cu({ ...bine, somn: jos - 30 }), AZI, true).titlu).toBe('Ai dormit mai puțin ca de obicei');
    expect(titlulZilei(cu({ ...bine, somn: sus + 30 }), AZI, true).titlu).toBe('Ai dormit mai mult ca de obicei');
    const obosit = cu({ ...bine, somn: 240, hrv: 20 });
    expect([titlulZilei(obosit, AZI, true).titlu, stareaDeStart(obosit, AZI)]).toEqual(['O zi bună pentru ceva ușor', 0]);
    expect(titlulZilei(cu({ somn: 432, puls: null, hrv: 61, cifre: {} }), AZI, true).rezumat).toBe('7 h 12 de somn, HRV 61 ms.');
  });

  it('spune ce lipsește când ceasul nu e purtat noaptea', () => {
    const fara = { somn: null, puls: null, hrv: null, cifre: {} };
    expect(titlulZilei(cu({ ...fara, antr: zile.flatMap((z) => z.antr).slice(0, 1) }), AZI, true).rezumat).toContain('Poartă ceasul și noaptea');
    expect(titlulZilei(cu({ ...fara, inima: [60] }), AZI, true).titlu).toBe('Ziua ta de până acum');
    expect(titlulZilei(goale, AZI, true).titlu).toBe('Încă nu avem datele de azi');
    expect(titlulZilei(goale, 3, false).titlu).toBe('Nimic de la ceas');
  });

  it('sfatul ține cont de antrenament, de oră și de cum te simți', () => {
    const z = cu({});
    expect(acum(10)(z, 1, [urmator(AZI_ISO)])).toEqual({ titlu: 'Azi e Run + Lift', motiv: 'Începe la 19:00. Până atunci ajunge o plimbare.' });
    expect(acum(20)(z, 0, [urmator(AZI_ISO), urmator('2026-10-08')]).motiv).toBe('Atât ajunge azi. Alergarea poate aștepta până mâine, la Run + Lift.');
    expect(acum(10)(z, 2, [urmator('2026-10-13')]).motiv).toContain('Următorul Run + Lift e marți.');
    expect(acum(22)(z).titlu).toBe('Culcă-te la timp');
    expect(acum(10)(z).motiv).toMatch(/ușor \d+% din timp\. Cu încă 30 de minute ajungi la \d+%/);
    expect(acum(10)(goale).motiv).toBe('Ține un ritm la care poți vorbi.');
    const antr = zile.flatMap((x) => x.antr).slice(0, 1);
    expect(acum(10)(cu({ antr })).titlu).toBe('Ajunge pe azi');
    expect([sfatulZilei(goale[0]).titlu, sfatulZilei({ ...goale[0], antr }).titlu]).toEqual(['Zi de pauză', expect.stringContaining(antr[0].nume)]);
  });

  it('numără corect minutele', () => {
    expect([1, 12, 20, 119, 100].map(minute)).toEqual(['1 minut', '12 minute', '20 de minute', '119 minute', '100 de minute']);
  });
});
