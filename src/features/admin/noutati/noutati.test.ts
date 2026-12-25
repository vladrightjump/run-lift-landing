// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { noutate } from '../../../../tests/support/builders/noutati';
import { adauga } from './memorie';
import type { Noutate } from './api';
import { cunoscute, detaliulNoutatii, numeleZilei, peZile, rezumatulNoutatilor, titlulNoutatii } from './noutati';

const faraAntrenament = { antrenament: null, ora: null };

describe('textul unei noutăți', () => {
  it('un „Vin” spune cine, la ce antrenament și, cât e proaspăt, câți vin', () => {
    expect(titlulNoutatii(noutate())).toBe('Ana Postică vine la antrenament');
    expect(detaliulNoutatii(noutate(), true)).toBe('joi, 8 oct, 06:10 · 9 vin');
    expect(detaliulNoutatii(noutate())).toBe('joi, 8 oct, 06:10');
  });
  it('înscrierea numără cu „de” de la 20', () => {
    const inscriere = noutate({ fel: 'inscriere', ...faraAntrenament, editie: 3, total: 24 });
    expect(detaliulNoutatii(inscriere, true)).toBe('Ediția 3 · 24 de înscriși');
    expect(detaliulNoutatii({ ...inscriere, total: 1 }, true)).toBe('Ediția 3 · 1 înscris');
  });
  it('părerea rămâne anonimă, iar cine n-are nume e „Cineva”', () => {
    const parere = noutate({ fel: 'parere', nume: null });
    expect([titlulNoutatii(parere), detaliulNoutatii(parere, true)]).toEqual(['Părere nouă de la grup', 'Anonimă']);
    expect(titlulNoutatii(noutate({ fel: 'cont', nume: ' ' }))).toBe('Cineva și-a făcut cont');
  });
  it('un fel necunoscut, venit de la un server mai nou, se sare', () => {
    expect(cunoscute([noutate(), noutate({ fel: 'altceva' as Noutate['fel'] })])).toHaveLength(1);
  });
});

it('lista se împarte pe zile, cu cererile care așteaptă deasupra', () => {
  const acum = Date.parse('2026-10-07T09:00:00Z');
  const zile = peZile([noutate({ zi: null }), noutate({ zi: '2026-10-05' }), noutate({ zi: '2026-10-07' }), noutate({ zi: '2026-10-06' })]);
  expect(zile.map(({ zi }) => numeleZilei(zi, acum))).toEqual(['Așteaptă un răspuns', 'Azi', 'Ieri', 'luni, 5 octombrie']);
});

it('rezumatul numără venirile, înscrierile și părerile, apoi restul', () => {
  expect(rezumatulNoutatilor([
    noutate(), noutate({ fel: 'proba' }), noutate({ fel: 'inscriere' }), noutate({ fel: 'parere' }), noutate({ fel: 'cont' }), noutate({ fel: 'renunt' }),
  ])).toBe('2 vin la antrenament · 1 la eveniment · 1 părere · încă 2');
});

it('o cerere de acces retrimisă după răspuns e din nou nouă; restul rămâne știut', () => {
  const stiute = adauga(['vot-1'], ['cerere-grup-7', 'vot-2']);
  expect(stiute).toEqual(['vot-1', 'cerere-grup-7', 'vot-2']);
  expect(adauga(stiute, ['vot-3'])).toEqual(['vot-1', 'vot-2', 'vot-3']);
});
