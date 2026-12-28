import { expect, it } from 'vitest';
import { inscriereOm } from '../../../../../../tests/support/builders/oameni';
import { membruSala } from '../../../../../../tests/support/builders/sala';
import type { SalaMembru } from '../api';
import type { Inscriere, ZiGrup } from './api';
import { aniversariApropiate, dataValida, dupaAniversare, oamenii, propuneri, urmatoareaAniversare } from './oameni';

const membru = (id: string, full_name: string, peste: Partial<SalaMembru> = {}) => membruSala(id, { full_name, telegram_membership: 'in_group', ...peste });
const lista = (inscrieri: Inscriere[], membri: SalaMembru[] = [], zile_grup: ZiGrup[] = []) => oamenii({ inscrieri, zile_grup, cu_urari: [] }, membri);
const nastut = (an: number | null, luna: number, zi: number) => ({ an, luna, zi });

it('strânge evenimentele și grupul într-o singură listă, fără cei care doar au ieșit din grup', () => {
  const oameni = lista(
    [inscriereOm('a', 'Rusu Ana', { membru: 'ana', editie: 3 }), inscriereOm('b', 'Dan Lupu')],
    [membru('ana', 'Ana'), membru('ion', 'Ion'), membru('plecat', 'Zoe', { telegram_membership: 'left' })],
  );
  expect(oameni.map((om) => [om.nume, om.membru?.id ?? null, om.editii])).toEqual([
    ['Dan Lupu', null, [7]], ['Ion', 'ion', []], ['Rusu Ana', 'ana', [3]],
  ]);
});

it('alege data scrisă de cele mai multe ori și le spune pe celelalte', () => {
  const [om] = lista(['1984-10-16', '1984-10-03', '1984-10-03'].map((nastere, i) => inscriereOm(`i${i}`, 'Mihai Pop', { nastere, email: 'x@exemplu.md' })));
  expect(om.nastere).toEqual({ zi: 3, luna: 10, an: 1984, sursa: 'inscriere', altele: ['1984-10-16'] });
});

it('data din fișa membrului câștigă, iar cea de la înscriere rămâne la vedere', () => {
  const inscrieri = [inscriereOm('a', 'Ana', { nastere: '1990-05-02', membru: 'ana' })];
  const nastere = (zi: number, luna: number, an: number | null = null) => lista(inscrieri, [membru('ana', 'Ana')], [{ membru: 'ana', zi, luna, an }])[0].nastere;
  expect(nastere(2, 5)).toMatchObject({ zi: 2, luna: 5, an: null, sursa: 'membru', altele: ['1990-05-02'] });
  expect(nastere(2, 5, 1990)).toMatchObject({ an: 1990, altele: [] });
  expect(nastere(3, 5)).toMatchObject({ zi: 3, luna: 5, an: null, sursa: 'membru', altele: ['1990-05-02'] });
  expect(nastere(2, 5, 1991)).toMatchObject({ an: 1991, altele: ['1990-05-02'] });
});

it('data scrisă de organizator trece peste cea de la înscriere, dar nu peste a membrului', () => {
  const inscrieri = [
    inscriereOm('a', 'Ana Rusu', { nastere: '1990-05-02', email: 'a@exemplu.md', zi_organizator: { zi: 3, luna: 5, an: 1990 } }),
    // O înscriere venită după corectură intră sub aceeași dată.
    inscriereOm('b', 'Ana Rusu', { nastere: '1990-05-02', email: 'a@exemplu.md' }),
  ];
  expect(lista(inscrieri)[0].nastere).toEqual({ zi: 3, luna: 5, an: 1990, sursa: 'organizator', altele: ['1990-05-02'] });
  const legate = inscrieri.map((i) => ({ ...i, membru: 'ana' }));
  expect(lista(legate, [membru('ana', 'Ana')], [{ membru: 'ana', zi: 4, luna: 5, an: null }])[0].nastere).toMatchObject({ zi: 4, sursa: 'membru' });
});

it.each<[boolean, number, number, number | null]>([
  [true, 29, 2, null], [true, 29, 2, 2000], [false, 29, 2, 2001], [false, 31, 4, null], [false, 0, 4, null], [false, 1, 13, null],
  [true, 27, 12, 2026], [false, 28, 12, 2026], [false, 1, 1, 90], [false, 1.5, 1, null], [false, NaN, 1, null],
])('data e bună (%s): %s.%s.%s', (buna, zi, luna, an) => {
  expect(dataValida({ zi, luna, an }, '2026-12-27')).toBe(buna);
});

it('propune numai perechi destul de sigure, cu cei care sunt în grup și nu sunt legați', () => {
  const membri = [membru('ana', 'Ana Rusu'), membru('ion', 'Ion'), membru('dan', 'Dan Lupu', { telegram_membership: 'kicked' })];
  const oameni = lista([
    inscriereOm('a', 'Rusu Ana'), inscriereOm('b', 'Ion Ceban'), inscriereOm('c', 'Dan Lupu'), inscriereOm('d', 'Ana Rusu', { membru: 'ana' }),
  ], membri);
  expect(propuneri(oameni, membri).map((p) => [p.om.nume, p.membru.id, p.motiv])).toEqual([['Rusu Ana', 'ana', 'același nume']]);
});

it('pune întâi numele, apoi contul, când soția s-a înscris din contul soțului', () => {
  const membri = [membru('el', 'Maxim Dima'), membru('ea', 'Alina D.'), membru('ion', 'Ion Ceban')];
  const oameni = lista([inscriereOm('a', 'Alina Dima', { din_cont: 'el' }), inscriereOm('b', 'Ceban Ion')], membri);
  expect(propuneri(oameni, membri).map((p) => [p.om.nume, p.membru.id])).toEqual([['Ceban Ion', 'ion'], ['Alina Dima', 'ea']]);
});

it('la egalitate alege data scrisă ultima', () => {
  const [om] = lista(['1984-10-16', '1984-10-03'].map((nastere, i) => inscriereOm(`i${i}`, 'Mihai Pop', { nastere, email: 'x@exemplu.md' })));
  expect(om.nastere).toMatchObject({ zi: 3, altele: ['1984-10-16'] });
});

it('numără zilele până la următoarea zi de naștere', () => {
  expect(urmatoareaAniversare(nastut(1990, 12, 27), '2026-12-27')).toEqual({ data: '2026-12-27', pesteZile: 0, implineste: 36 });
  expect(urmatoareaAniversare(nastut(1990, 1, 2), '2026-12-27')).toEqual({ data: '2027-01-02', pesteZile: 6, implineste: 37 });
  expect(urmatoareaAniversare(nastut(null, 12, 26), '2026-12-27')).toEqual({ data: '2027-12-26', pesteZile: 364, implineste: null });
  expect(urmatoareaAniversare(nastut(2000, 2, 29), '2026-12-27').data).toBe('2027-02-28');
  expect(urmatoareaAniversare(nastut(2000, 2, 29), '2027-12-27').data).toBe('2028-02-29');
});

it('arată cele din 30 de zile sau, când nu e niciuna, prima care vine', () => {
  const oameni = lista([
    inscriereOm('a', 'Ana', { nastere: '1990-01-26' }), inscriereOm('b', 'Bogdan', { nastere: '1990-01-05' }),
    inscriereOm('c', 'Carmen', { nastere: '1990-06-01' }), inscriereOm('d', 'Dan'),
    inscriereOm('e', 'Dora', { nastere: '1985-06-01' }),
  ]);
  const nume = (azi: string) => aniversariApropiate(oameni, azi).map((om) => om.nume);
  expect(nume('2026-12-27')).toEqual(['Bogdan', 'Ana']);
  expect(nume('2026-02-10')).toEqual(['Carmen', 'Dora']);
  expect(dupaAniversare(oameni, '2026-12-27')).toHaveLength(4);
});

it('arată celelalte nume cu care s-a înscris, fără cele scrise doar altfel', () => {
  const inscrieri = ['Ana Rusu', 'RUSU Ana', 'Ana Rusu', 'Ana'].map((nume, i) => inscriereOm(`n${i}`, nume, { email: 'n@exemplu.md' }));
  const [om] = oamenii({ inscrieri, zile_grup: [], cu_urari: [] }, []);
  expect([om.nume, om.alteNume]).toEqual(['Ana Rusu', ['Ana']]);
});
