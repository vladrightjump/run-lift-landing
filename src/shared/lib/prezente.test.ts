import { describe, expect, it } from 'vitest';
import { peLuni, progres } from './prezente';

const zi = (date: string, came = true) => ({ date, came });

describe('progresul', () => {
  it('numără luna, totalul și seria, fără să rupă săptămâna neîncheiată', () => {
    const zile = [zi('2026-11-24', false), zi('2026-12-01'), zi('2026-12-03', false), zi('2026-12-10'), zi('2026-12-15'), zi('2026-12-22', false)];
    expect(progres(zile, '2026-12-22')).toEqual({ luna: 3, total: 3, serie: 3, serieMaxima: 3 });
    // O săptămână încheiată fără prezență rupe seria, dar nu și maximul.
    expect(progres(zile, '2026-12-28')).toMatchObject({ serie: 0, serieMaxima: 3 });
  });
  it('o săptămână fără antrenamente ținute nu rupe seria', () => {
    expect(progres([zi('2026-12-01'), zi('2026-12-15')], '2026-12-16').serie).toBe(2);
  });
  it('grupează pe luni, cea mai nouă întâi', () => {
    expect(peLuni([zi('2026-11-24'), zi('2026-12-01', false), zi('2026-12-03')], 1))
      .toMatchObject([{ luna: '2026-12', venite: 1, zile: [{ date: '2026-12-01' }, { date: '2026-12-03' }] }]);
  });
});
