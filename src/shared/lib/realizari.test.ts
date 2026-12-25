import { describe, expect, it } from 'vitest';
import { proaspete, realizari } from './realizari';

const zi = (date: string, came = true) => ({ date, came });
/** Marțea și joia, din `deLa`, `cate` antrenamente la rând. */
const antrenamente = (deLa: string, cate: number) => {
  const zile = [];
  for (let d = Date.parse(deLa); zile.length < cate; d += 86_400_000) {
    if ([2, 4].includes(new Date(d).getUTCDay())) zile.push(zi(new Date(d).toISOString().slice(0, 10)));
  }
  return zile;
};
const nume = (lista: { nume: string }[]) => lista.map((r) => r.nume);

describe('realizările', () => {
  it('dau fiecărui prag ziua în care a fost atins, cea mai nouă întâi', () => {
    const zile = antrenamente('2026-09-01', 11);
    const { obtinute } = realizari(zile, '2026-10-07');
    expect(obtinute.map((r) => [r.nume, r.data])).toEqual([
      ['Toată luna septembrie', '2026-10-01'],
      ['10 antrenamente', '2026-10-01'],
      ['4 săptămâni la rând', '2026-09-22'],
      ['Primul antrenament', '2026-09-01'],
    ]);
  });

  it('spun cât mai e până la următoarele', () => {
    const { urmeaza } = realizari(antrenamente('2026-09-01', 11), '2026-10-07');
    expect(urmeaza.map((r) => [r.nume, r.pana])).toEqual([
      ['Toată luna octombrie', '2 din 2 până acum'],
      ['25 de antrenamente', '11 din 25'],
      ['12 săptămâni la rând', '6 din 12'],
    ]);
  });

  it('luna întreagă cere toate antrenamentele ei, cel puțin patru, și vine după ce se termină', () => {
    const luna = antrenamente('2026-11-03', 8);
    expect(nume(realizari(luna, '2026-11-30').obtinute)).not.toContain('Toată luna noiembrie');
    expect(nume(realizari(luna, '2026-12-01').obtinute)).toContain('Toată luna noiembrie');
    expect(nume(realizari(luna.slice(0, 3), '2026-12-01').obtinute)).toEqual(['Primul antrenament']);
    expect(nume(realizari([...luna.slice(0, 7), zi(luna[7].date, false)], '2026-12-01').obtinute)).not.toContain('Toată luna noiembrie');
  });

  it('un antrenament ratat scoate luna de acum din listă, fără să-l pomenească', () => {
    expect(nume(realizari([zi('2026-12-01'), zi('2026-12-03', false)], '2026-12-04').urmeaza))
      .toEqual(['10 antrenamente', '4 săptămâni la rând']);
  });

  it('o serie ruptă rămâne obținută, iar următoarea se numără de la capăt', () => {
    const zile = [...antrenamente('2026-09-01', 8), zi('2026-10-01', false), zi('2026-10-08')];
    const { obtinute, urmeaza } = realizari(zile, '2026-10-09');
    expect(nume(obtinute)).toContain('4 săptămâni la rând');
    expect(urmeaza.at(-1)).toMatchObject({ nume: '12 săptămâni la rând' });
  });

  it('fără nicio prezență nu e nimic obținut', () => {
    expect(realizari([zi('2026-12-01', false)], '2026-12-02').obtinute).toEqual([]);
  });
});

it('felicită doar ce e nou și neînchis', () => {
  const { obtinute } = realizari(antrenamente('2026-09-01', 11), '2026-10-07');
  expect(nume(proaspete(obtinute, '2026-10-07'))).toEqual(['Toată luna septembrie', '10 antrenamente', '4 săptămâni la rând']);
  expect(nume(proaspete(obtinute, '2026-10-07', ['luna:2026-09', 'serie:4']))).toEqual(['10 antrenamente']);
  expect(proaspete(obtinute, '2027-02-01')).toEqual([]);
});
