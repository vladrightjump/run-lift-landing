import { describe, expect, it } from 'vitest';
import { IMPLICIT, citesteConfigurare, filtreActive, interval } from './configurare';

describe('configurarea ecranului Statistici', () => {
  it('JSON stricat sau gol dă setările implicite', () => {
    expect(citesteConfigurare(null)).toEqual(IMPLICIT);
    expect(citesteConfigurare('{nu')).toEqual(IMPLICIT);
  });

  it('păstrează ce e valid și repară restul', () => {
    const c = citesteConfigurare(JSON.stringify({
      perioada: '6', de: '2026-01-01', pana: 'ieri', zile: [2, 2, 9, 'x'], membri: 'activi', organizatori: 'da',
      editii: [3, -1], masura: 'altceva', fila: 'parc', grupare: 'saptamana', top: 7, sectiuni: ['grafic', 'necunoscut'],
    }));
    expect(c).toEqual({
      ...IMPLICIT, perioada: '6', de: '2026-01-01', pana: '', zile: [2], membri: 'activi', organizatori: false,
      editii: [3], grupare: 'saptamana', sectiuni: ['grafic'], fila: 'parc',
    });
  });

  it('perioadele iau luni întregi, față de azi', () => {
    const azi = '2026-12-19';
    expect(interval({ ...IMPLICIT, perioada: 'tot' }, azi)).toEqual({ de: null, pana: null });
    expect(interval({ ...IMPLICIT, perioada: 'an' }, azi)).toEqual({ de: '2026-01-01', pana: null });
    expect(interval({ ...IMPLICIT, perioada: '3' }, azi)).toEqual({ de: '2026-10-01', pana: null });
    expect(interval({ ...IMPLICIT, perioada: '12' }, '2026-02-10')).toEqual({ de: '2025-03-01', pana: null });
    expect(interval({ ...IMPLICIT, perioada: 'alta', de: '2026-08-01', pana: '' }, azi)).toEqual({ de: '2026-08-01', pana: null });
  });

  it('numără filtrele active', () => {
    expect(filtreActive(IMPLICIT)).toBe(0);
    expect(filtreActive({ ...IMPLICIT, zile: [1], editii: [2], masura: 'noi' })).toBe(1);
    expect(filtreActive({ ...IMPLICIT, perioada: '3', organizatori: true })).toBe(2);
  });
});
