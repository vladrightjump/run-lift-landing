import { describe, expect, it } from 'vitest';
import { citesteTimp, insigne, panaLa, recorduri, scrieTimp } from './progres';

it('dă insignele la prag și arată cât mai e', () => {
  const lista = insigne({ luna: 0, total: 12, serie: 0, serieMaxima: 3 });
  expect(lista.filter((i) => i.obtinuta).map((i) => i.cifra)).toEqual(['1', '10']);
  expect(lista.find((i) => i.nume === '4 săptămâni la rând')).toMatchObject({ facut: 3, obtinuta: false });
});

describe('recordurile', () => {
  const r = (id: string, seconds: number, done_on: string) => ({ id, kind: 'run_5k', seconds, done_on });
  it('compară recordul cu cel dinaintea lui', () => {
    const [cinci] = recorduri([r('c', 1450, '2026-12-01'), r('a', 1500, '2026-10-01'), r('b', 1480, '2026-11-01'), r('d', 1490, '2026-12-10')]);
    expect(cinci).toMatchObject({ record: { id: 'c' }, castig: 30 });
    expect(cinci.toate.map((x) => x.id)).toEqual(['d', 'c', 'b', 'a']);
  });
  it('citește și scrie timpii', () => {
    expect(citesteTimp('24:10')).toBe(1450);
    expect(citesteTimp('1:05:09')).toBe(3909);
    expect(citesteTimp('75:00')).toBe(4500);
    for (const gresit of ['', '24', '24:70', '1:75:00', '0:00']) expect(citesteTimp(gresit)).toBeNull();
    expect([scrieTimp(1450), scrieTimp(3909), scrieTimp(5)]).toEqual(['24:10', '1:05:09', '0:05']);
  });
});

it('spune cât mai e până la start', () => {
  const min = 60_000;
  expect([panaLa(35 * 60 * min), panaLa(48 * 60 * min), panaLa(200 * min), panaLa(60 * min), panaLa(12 * min)])
    .toEqual(['1 zi 11 h', '2 zile', '3 h 20 min', '1 h', '12 min']);
});
