import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { rulareCopie } from '../../../../../tests/support/handlers';
import { extractDirective } from '../../../../shared/lib/deployConfig';
import { ADRESA_RULARI, candCopia, copieDeRezolvat, stareaCopiei } from './copieBazei';

const ACUM = Date.parse('2027-01-04T10:00:00Z');
const DUMINICA = '2027-01-03T20:17:00.000Z';

describe('starea copiei bazei', () => {
  it('ultima rulare reușită, de cel mult opt zile, e bună', () => {
    expect(stareaCopiei([rulareCopie(DUMINICA)], ACUM)).toEqual({ fel: 'buna', la: DUMINICA });
  });

  it('o rulare care încă merge nu schimbă starea', () => {
    expect(stareaCopiei([rulareCopie(ACUM, null), rulareCopie(DUMINICA)], ACUM).fel).toBe('buna');
  });

  it('una picată după cea reușită se vede, cu data ultimei reușite', () => {
    const stare = stareaCopiei([rulareCopie(ACUM, 'failure', 7), rulareCopie(DUMINICA)], ACUM);
    expect(stare).toEqual({ fel: 'picata', la: DUMINICA, id: 7 });
    expect(copieDeRezolvat(stare, ACUM)).toMatchObject({
      titlu: 'Copia bazei a picat',
      detaliu: expect.stringContaining('ieri, 22:17'),
      actiune: { link: expect.stringMatching(/\/actions\/runs\/7$/) },
    });
  });

  it('una reușită după cea picată închide problema', () => {
    expect(stareaCopiei([rulareCopie(DUMINICA), rulareCopie('2027-01-03T20:00:00Z', 'failure')], ACUM).fel).toBe('buna');
  });

  it('peste opt zile fără copie, sau niciuna, înseamnă întârziere', () => {
    expect(stareaCopiei([rulareCopie('2026-12-27T20:17:00Z')], ACUM).fel).toBe('buna');
    expect(stareaCopiei([rulareCopie('2026-12-27T09:00:00Z')], ACUM).fel).toBe('veche');
    expect(stareaCopiei([], ACUM)).toEqual({ fel: 'veche', la: null });
  });
});

it('ziua se socotește la Chișinău', () => {
  expect(candCopia('2027-01-03T22:30:00Z', ACUM)).toBe('azi, 00:30');
  expect(candCopia(DUMINICA, ACUM)).toBe('ieri, 22:17');
  expect(candCopia('2026-12-27T20:17:00Z', ACUM)).toMatch(/^27 dec\.?, 22:17$/);
});

it('CSP-ul site-ului lasă adminul să întrebe GitHub', () => {
  const surse = extractDirective(JSON.parse(readFileSync('vercel.json', 'utf8')), 'connect-src').trim().split(' ');
  expect(surse.some((s) => s.startsWith('https://api.github.com/') && ADRESA_RULARI.startsWith(s))).toBe(true);
});
