import { describe, expect, it } from 'vitest';
import { inscriereOm } from '../../../../../../tests/support/builders/oameni';
import { membruSala } from '../../../../../../tests/support/builders/sala';
import type { Inscriere } from './api';
import { cuvinte, grupeaza, potriveste } from './potrivire';

const pe = (email: string, nume: string, nastere: string | null = null, peste: Partial<Inscriere> = {}) =>
  inscriereOm(`${email}-${nume}-${nastere}`, nume, { email: `${email}@exemplu.md`, nastere, ...peste });
const nume = (grupuri: Inscriere[][]) => grupuri.map((g) => g.map((i) => i.nume));

it('scrie la fel numele cu diacritice, chirilice și litere schimbate', () => {
  expect(cuvinte('Guțu  VICTOR')).toEqual(['gutu', 'victor']);
  expect(cuvinte('Юрий Чебан')).toEqual(['iurii', 'ceban']);
  expect(cuvinte('Ionashko')).toEqual(cuvinte('Ионашко'));
  expect(cuvinte('D.-G. 7')).toEqual(['d', 'g']);
});

describe('înscrierile aceluiași om', () => {
  it.each([
    ['numele invers', 'Ana Rusu', 'Rusu Ana'],
    ['doar prenumele', 'Ana', 'Ana Rusu'],
    ['numele prescurtat', 'Vlad Dima', 'Vladislav Dima'],
    ['o greșeală de tastare', 'Andrei Dabija', 'Dabiga Andrei'],
  ])('se unesc pe același email: %s', (_, a, b) => {
    expect(grupeaza([pe('x', a), pe('x', b)])).toHaveLength(1);
  });

  it('se unesc după telefon, oricum ar fi scris', () => {
    expect(grupeaza([pe('x', 'Ana Rusu', null, { telefon: '+373 69 123 456' }), pe('y', 'Ana Rusu', null, { telefon: '069123456' })])).toHaveLength(1);
    expect(grupeaza([pe('x', 'Ana Rusu'), pe('y', 'Ana Rusu')])).toHaveLength(2);
  });

  it('soții care s-au înscris unul pe altul rămân doi oameni', () => {
    expect(nume(grupeaza([
      pe('ea', 'Alina Dima', '1988-08-04'), pe('ea', 'Maxim Dima', '1987-06-03'),
      pe('el', 'Maxim Dima', '1987-06-03', { telefon: '069000001' }), pe('el', 'Alina Dima', '1988-08-04'),
    ].map((i) => (i.nume === 'Maxim Dima' ? { ...i, telefon: '069000001' } : { ...i, telefon: '069000002' }))))).toEqual([
      ['Alina Dima', 'Alina Dima'], ['Maxim Dima', 'Maxim Dima'],
    ]);
  });

  it('Victor și Victoria cu date diferite rămân doi oameni; cu aceeași dată sunt unul', () => {
    expect(grupeaza([pe('x', 'Victor Rusu', '1990-01-02'), pe('x', 'Victoria Rusu', '1992-05-06')])).toHaveLength(2);
    expect(grupeaza([pe('x', 'Alex Crr', '1990-01-02'), pe('x', 'Alex Crudu', '1990-01-02')])).toHaveLength(1);
  });

  it('doi oameni nu devin unul printr-o a treia înscriere care seamănă cu amândoi', () => {
    expect(nume(grupeaza([pe('x', 'Victor Rusu'), pe('x', 'Victor Rusu', '1990-01-02'), pe('x', 'Victoria Rusu', '1992-05-06')])))
      .toEqual([['Victor Rusu', 'Victor Rusu'], ['Victoria Rusu']]);
    expect(nume(grupeaza([pe('x', 'Alina Dima', '1988-08-04'), pe('x', 'Maxim Dima', '1987-06-03'), pe('x', 'Dima', '1987-06-03')])))
      .toEqual([['Alina Dima'], ['Maxim Dima', 'Dima']]);
    expect(grupeaza([pe('x', 'Alina Dima'), pe('x', 'Dima'), pe('x', 'Maxim Dima')])).toHaveLength(2);
    expect(grupeaza([pe('x', 'Alina Dima', '1988-08-04'), pe('x', 'A. Dima', '1985-01-01')])).toHaveLength(2);
  });

  it('un nume scurtat rămâne lângă cel întreg când îi leagă data', () => {
    expect(grupeaza([pe('x', 'Alex Crudu', '1990-01-02'), pe('x', 'Alex Crudu'), pe('x', 'Alex Crr', '1990-01-02')])).toHaveLength(1);
  });

  it('numele sigur are întâietate față de cel asemănător, oricare ar fi ordinea', () => {
    expect(nume(grupeaza([pe('x', 'Victor Rusu'), pe('x', 'Victoria Rusu', '1992-05-06'), pe('x', 'Victor Rusu', '1990-01-02')])))
      .toEqual([['Victor Rusu', 'Victor Rusu'], ['Victoria Rusu']]);
  });

  it('păstrează ordinea înscrierilor', () => {
    expect(nume(grupeaza([pe('x', 'Vladislav Dima'), pe('x', 'Vlad Dima', '1990-01-01'), pe('x', 'Vladislav Dima', '1990-01-01')])))
      .toEqual([['Vladislav Dima', 'Vlad Dima', 'Vladislav Dima']]);
  });

  it('o dată greșită nu desparte același nume', () => {
    expect(grupeaza([pe('x', 'Ana Rusu', '1990-01-02'), pe('x', 'Ana Rusu', '1990-02-01')])).toHaveLength(1);
  });

  it('ce e legat de același membru e un singur om, iar membrii diferiți nu se unesc', () => {
    expect(grupeaza([pe('x', 'Ana', null, { membru: 'm1' }), pe('y', 'Rusu', null, { membru: 'm1' })])).toHaveLength(1);
    expect(grupeaza([pe('x', 'Ana', '1990-01-01', { membru: 'm1' }), pe('x', 'Ana', '1990-01-02', { membru: 'm2' }), pe('x', 'Ana')])).toHaveLength(2);
    // Înscrierea nelegată vine prima: după ce intră la m1, nu-l mai aduce și pe m2.
    expect(grupeaza([pe('x', 'Ana'), pe('x', 'Ana', null, { membru: 'm1', id: 'b' }), pe('x', 'Ana', null, { membru: 'm2', id: 'c' })])).toHaveLength(2);
  });
});

describe('potrivirea cu un membru', () => {
  const nivel = (numeOm: string, full_name: string, telegram_username: string | null = null) =>
    potriveste([inscriereOm('i', numeOm)], membruSala('m', { full_name, telegram_username })).nivel;
  it.each<[number, string, string, string?]>([
    [4, 'Gutu Victor', 'Guțu Victor Realtor'],
    [4, 'Maxim Ionasco', 'Максим Ионашко'],
    [3, 'Ana Maria Rusu', 'Ana Maria Popa'],
    [4, 'Igor Ionasco', 'Игорь Ионашко'],
    [3, 'Andrei Secu', 'Andrei S.', 'secuandrei'],
    [3, 'Artur Oprea', 'Artur O.'],
    [3, 'Victor Rusu', 'Victoria Rusu'],
    [1, 'Andrei Secu', 'Andrei'],
    [1, 'Maxim Dima', 'Alina Dima'],
    [0, 'Dan Guțu', 'D G'],
    [0, 'Ana Rusu', 'NT', 'altcineva'],
  ])('%i: %s și %s', (asteptat, om, membru, utilizator) => {
    expect(nivel(om, membru, utilizator)).toBe(asteptat);
  });

  it('formularul trimis din contul legat de Telegram e cel mai bun semn, dacă și numele se potrivește', () => {
    const dinCont = (full_name: string) => potriveste([inscriereOm('i', 'Ana Dima', { din_cont: 'm' })], membruSala('m', { full_name }));
    expect(dinCont('Ana D.')).toEqual({ nivel: 4, motiv: 's-a înscris din contul legat de Telegram' });
    // Soțul care și-a înscris soția din contul lui.
    expect(dinCont('Maxim Dima')).toEqual({ nivel: 2, motiv: 'înscris din contul acestui membru, dar numele diferă' });
  });
});
