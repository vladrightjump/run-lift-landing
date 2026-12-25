import { describe, expect, it } from 'vitest';
import { insignaRegulii, proaspete, realizari as calculeaza } from './realizari';
import { dinRaspuns, REGULI_IMPLICITE, type Fel, type Regula } from './reguliRealizari';

const realizari = (zile: Parameters<typeof calculeaza>[0], azi: string, lista = REGULI_IMPLICITE.lista) => calculeaza(zile, azi, { active: true, lista });
const regula = (fel: Fel, prag: number, rest: Partial<Regula> = {}): Regula => ({ fel, prag, nume: '', urare: '', activa: true, ...rest });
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

describe('regulile din admin', () => {
  const zile = antrenamente('2026-09-01', 11);
  it('schimbă pragurile și textele, în orice ordine ar fi scrise', () => {
    const { obtinute, urmeaza } = realizari(zile, '2026-10-07', [
      regula('total', 20), regula('total', 5, { nume: 'Cinci din cinci', urare: 'Bravo!' }), regula('luna', 4, { nume: 'Fără pauză în {luna}' }),
    ]);
    expect(obtinute.map((r) => [r.nume, r.urare, r.data])).toEqual([
      ['Fără pauză în septembrie', 'Ai venit la toate antrenamentele din septembrie.', '2026-10-01'],
      ['Cinci din cinci', 'Bravo!', '2026-09-15'],
    ]);
    expect(nume(urmeaza)).toEqual(['Fără pauză în octombrie', '20 de antrenamente']);
  });

  it('cele oprite nu se dau și nu apar la ce urmează', () => {
    const { obtinute, urmeaza } = realizari(zile, '2026-10-07', [regula('total', 5, { activa: false }), regula('total', 20, { activa: false }), regula('luna', 4, { activa: false })]);
    expect([...obtinute, ...urmeaza]).toEqual([]);
  });

  it('luna întreagă poate cere mai multe antrenamente', () => {
    expect(nume(realizari(zile, '2026-10-07', [regula('luna', 9)]).obtinute)).toEqual(['Toată luna septembrie']);
    expect(realizari(zile, '2026-10-07', [regula('luna', 10)]).obtinute).toEqual([]);
  });

  it('numără lunile întregi, chiar dacă insigna lunii e oprită', () => {
    const treiLuni = antrenamente('2026-09-01', 26);
    const reguli = [regula('luna', 4, { activa: false }), regula('luni', 2), regula('luni', 3)];
    const { obtinute, urmeaza } = realizari(treiLuni, '2026-11-30', reguli);
    expect(obtinute.map((r) => [r.nume, r.data])).toEqual([['2 luni întregi', '2026-11-01']]);
    expect(urmeaza.map((r) => [r.nume, r.pana])).toEqual([['3 luni întregi', '2 din 3']]);
    expect(nume(realizari(treiLuni, '2026-12-01', reguli).obtinute)).toEqual(['3 luni întregi', '2 luni întregi']);
  });

  it('totalul pe an se ia din nou în fiecare an', () => {
    const { obtinute, urmeaza } = realizari([...antrenamente('2025-12-02', 5), ...antrenamente('2026-01-01', 6)], '2026-02-01', [regula('an', 5), regula('an', 8)]);
    expect(obtinute.map((r) => [r.id, r.nume, r.data])).toEqual([['an:2026:5', '5 antrenamente în 2026', '2026-01-15'], ['an:2025:5', '5 antrenamente în 2025', '2025-12-16']]);
    expect(urmeaza.map((r) => [r.nume, r.pana])).toEqual([['8 antrenamente în 2026', '6 din 8']]);
  });

  it('au un exemplu pentru fiecare fel', () => {
    expect((['total', 'serie', 'luna', 'luni', 'an'] as const).map((fel) => insignaRegulii(regula(fel, 25), '2026-12-25').nume))
      .toEqual(['25 de antrenamente', '25 de săptămâni la rând', 'Toată luna decembrie', '25 de luni întregi', '25 de antrenamente în 2026']);
  });
});

it('pune „de” doar unde se spune', () => {
  const total = (prag: number) => insignaRegulii({ fel: 'total', prag, nume: '', urare: '', activa: true }, '2026-12-25').nume;
  expect([19, 20, 100, 101, 119, 120, 200].map(total)).toEqual(['19 antrenamente', '20 de antrenamente', '100 de antrenamente',
    '101 antrenamente', '119 antrenamente', '120 de antrenamente', '200 de antrenamente']);
});

it('cele gata făcute lipsă din ce s-a salvat apar oprite, iar cele salvate rămân cum sunt', () => {
  const { lista } = dinRaspuns({ revision: 1, settings: { active: true, lista: [regula('total', 15), regula('total', 10, { nume: 'Zece' }), regula('luna', 6)] } }).reguli;
  expect(lista.filter((r) => r.activa)).toEqual([regula('total', 15), regula('total', 10, { nume: 'Zece' }), regula('luna', 6)]);
  expect(lista.filter((r) => r.fel === 'luna')).toHaveLength(1);
  expect(lista).toHaveLength(REGULI_IMPLICITE.lista.length + 1);
});
