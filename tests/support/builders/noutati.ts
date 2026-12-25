import type { Noutate } from '../../../src/features/admin/noutati/api';

export const noutate = (peste: Partial<Noutate> = {}): Noutate => ({
  id: 'vot-1', fel: 'vine', nume: 'Ana Postică', text: null,
  la: '2026-10-07T08:40:00Z', zi: '2026-10-07', antrenament: '2026-10-08', ora: '06:10', editie: null, total: 9,
  ...peste,
});

/** Câte una din fiecare fel obișnuit, raportate la `acum`. */
export const saptamanaDeNoutati = (acum: number): Noutate[] => {
  const cand = (minute: number) => {
    const la = new Date(acum - minute * 60_000).toISOString();
    return { la, zi: la.slice(0, 10) };
  };
  const eveniment = { antrenament: null, ora: null, editie: 3 };
  const altele = { antrenament: null, ora: null, total: null };
  return [
    noutate({ id: 'cerere-cerere_grup-1', fel: 'cerere_grup', nume: 'Radu Bejan', ...altele, la: null, zi: null }),
    noutate({ id: 'parere-1', fel: 'parere', nume: null, ...altele, la: null, zi: cand(5).zi }),
    noutate({ ...cand(5) }),
    noutate({ id: 'inscriere-1', fel: 'inscriere', nume: 'Maria Rusu', ...eveniment, total: 24, ...cand(42) }),
    noutate({ id: 'vot-2', fel: 'nu_mai_vine', nume: 'Igor Groza', ...cand(75) }),
    noutate({ id: 'obiectiv-1', fel: 'obiectiv', nume: 'Elena Ceban', ...altele, text: 'Primii 10 km fără pauză', ...cand(26 * 60) }),
    noutate({ id: 'proba-1', fel: 'proba', nume: 'Victor Pînzaru', total: null, ...cand(27 * 60) }),
    noutate({ id: 'renunt-1', fel: 'renunt', nume: 'Olga Sîrbu', ...eveniment, total: 23, ...cand(50 * 60) }),
    noutate({ id: 'intrebare-1', fel: 'intrebare', nume: 'Dan', ...altele, text: 'Pot veni dacă n-am alergat niciodată?', ...cand(51 * 60) }),
  ];
};
