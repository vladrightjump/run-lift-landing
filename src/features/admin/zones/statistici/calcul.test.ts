import { describe, expect, it } from 'vitest';
import { lunaScurta, statisticiEvenimente, statisticiGrup, type AntrenamentStat, type RaspunsStat } from './calcul';

const sesiune = (id: string, session_date: string, status = 'done'): AntrenamentStat => ({ id, session_date, status });
const da = (session_id: string, member_id: string): RaspunsStat => ({ session_id, member_id, response: 'yes' });
const membri = [
  { id: 'a', full_name: 'Ana', is_admin: false, status: 'active' },
  { id: 'b', full_name: 'Bogdan', is_admin: false, status: 'active' },
  { id: 'c', full_name: 'Cristi', is_admin: false, status: 'cancelled' },
  { id: 'org', full_name: 'Vlad', is_admin: true, status: 'active' },
];

describe('statisticiGrup', () => {
  const antrenamente = [
    sesiune('s1', '2026-09-01'),
    sesiune('s2', '2026-09-03'),
    sesiune('anulat', '2026-09-08', 'cancelled'),
    // Octombrie fără antrenamente: luna apare, goală.
    sesiune('s3', '2026-11-03'),
    sesiune('viitor', '2026-12-30', 'scheduled'),
  ];
  const raspunsuri = [
    da('s1', 'a'), da('s1', 'b'), da('s1', 'org'), da('s1', 'a'),
    da('s2', 'a'), da('s2', 'c'),
    { session_id: 's3', member_id: 'b', response: 'no' as const }, da('s3', 'a'),
    da('anulat', 'a'), da('viitor', 'a'),
  ];
  const s = statisticiGrup(antrenamente, raspunsuri, membri, '2026-12-19');

  it('numără doar antrenamentele ținute și sportivii, fără dubluri', () => {
    expect(s.antrenamente).toBe(3);
    expect(s.prezente).toBe(5);
    expect(s.oameni).toBe(3);
    expect(s.prima).toBe('2026-09-01');
    expect(s.topAntrenamente[0]).toEqual({ id: 's1', data: '2026-09-01', oameni: 2 });
  });

  it('pune lunile la rând, cu cele goale, și alege cea mai bună lună după medie', () => {
    expect(s.luni.map((l) => [l.luna, l.antrenamente, l.medie, l.oameni, l.noi])).toEqual([
      ['2026-09', 2, 2, 3, 3],
      ['2026-10', 0, 0, 0, 0],
      ['2026-11', 1, 1, 1, 0],
    ]);
    expect(s.ceaMaiBunaLuna?.luna).toBe('2026-09');
    // Bogdan și Cristi n-au mai venit după septembrie; ultima lună ținută nu are „pierduți".
    expect(s.luni[0].pierduti).toBe(2);
    expect(s.luni[2].pierduti).toBe(0);
  });

  it('dă media pe zilele săptămânii, de luni', () => {
    expect(s.zile).toEqual([{ zi: 'marți', antrenamente: 2, medie: 1.5 }, { zi: 'joi', antrenamente: 1, medie: 2 }]);
  });

  it('clasează după prezențe și calculează seria de săptămâni', () => {
    expect(s.loiali[0]).toMatchObject({ nume: 'Ana', prezente: 3, serie: 2, prima: '2026-09-01', ultima: '2026-11-03' });
    expect(s.loiali.map((m) => m.nume)).not.toContain('Vlad');
  });

  it('retenția numără cine a început acum peste o lună', () => {
    expect(s.retentie).toEqual({ noi: 3, revenitDupaO_luna: 1, activi: 0 });
  });

  it('fără antrenamente nu cade', () => {
    const gol = statisticiGrup([], [], membri, '2026-12-19');
    expect(gol).toMatchObject({ antrenamente: 0, medie: 0, luni: [], ceaMaiBunaLuna: null, retentie: null });
  });
});

describe('statisticiEvenimente', () => {
  const r = (editie: number, email: string, nume = email, prezent?: boolean | null) => ({ editie, email, nume, prezent });
  const s = statisticiEvenimente([
    r(1, 'ana@x.md', 'Ana'), r(1, 'bo@x.md'),
    r(2, ' ANA@x.md ', 'Ana P.', true), r(2, 'nou@x.md', 'Nou', false), r(2, 'bo@x.md'),
    r(3, 'ana@x.md', 'Ana'),
  ]);

  it('leagă oamenii după email normalizat și numără revenirile', () => {
    expect(s.oameni).toBe(3);
    expect(s.revin).toBe(2);
    expect(s.inscrieri).toBe(6);
    expect(s.editii.map((e) => [e.editie, e.inscrisi, e.noi, e.revenire])).toEqual([[1, 2, 2, 0], [2, 3, 1, 2], [3, 1, 0, 1]]);
    expect(s.record?.editie).toBe(2);
    expect(s.fideli[0]).toEqual({ nume: 'Ana', editii: 3 });
  });

  it('„au venit" rămâne gol până la primul check-in bifat', () => {
    expect(s.editii[0].prezenti).toBeNull();
    expect(s.editii[1].prezenti).toBe(1);
  });
});

it('lunaScurta', () => {
  expect(lunaScurta('2026-08')).toBe('aug 26');
});
