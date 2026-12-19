import { describe, expect, it } from 'vitest';
import { statisticiEvenimente, statisticiGrup, type AntrenamentStat, type RaspunsStat } from './calcul';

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
    expect(s.perioade.map((l) => [l.cheie, l.eticheta, l.antrenamente, l.medie, l.oameni, l.noi])).toEqual([
      ['2026-09', 'sep 26', 2, 2, 3, 3],
      ['2026-10', 'oct 26', 0, 0, 0, 0],
      ['2026-11', 'nov 26', 1, 1, 1, 0],
    ]);
    expect(s.ceaMaiBuna?.cheie).toBe('2026-09');
    // Bogdan și Cristi n-au mai venit după septembrie; ultima lună ținută nu are „pierduți".
    expect(s.perioade[0].pierduti).toBe(2);
    expect(s.perioade[2].pierduti).toBe(0);
    expect(s.perioade[0].sesiuni).toEqual([{ id: 's1', data: '2026-09-01', oameni: 2 }, { id: 's2', data: '2026-09-03', oameni: 2 }]);
  });

  it('grupează pe săptămâni, cu cele goale între ele', () => {
    const sapt = statisticiGrup(antrenamente, raspunsuri, membri, '2026-12-19', {}, 'saptamana');
    expect(sapt.perioade[0]).toMatchObject({ cheie: '2026-08-31', eticheta: '31 aug', antrenamente: 2, oameni: 3 });
    expect(sapt.perioade.at(-1)?.cheie).toBe('2026-11-02');
    expect(sapt.perioade).toHaveLength(10);
  });

  it('filtrează perioada și zilele, dar „noi" rămâne pe tot istoricul', () => {
    const toamna = statisticiGrup(antrenamente, raspunsuri, membri, '2026-12-19', { de: '2026-09-02' });
    expect(toamna.antrenamente).toBe(2);
    expect(toamna.oameni).toBe(2);
    expect(toamna.perioade[0].noi).toBe(2);
    // Ana a venit prima dată în septembrie: în filtrul din noiembrie nu mai e „nouă".
    const noiembrie = statisticiGrup(antrenamente, raspunsuri, membri, '2026-12-19', { de: '2026-11-01' });
    expect(noiembrie.perioade).toHaveLength(1);
    expect(noiembrie.perioade[0]).toMatchObject({ oameni: 1, noi: 0 });
    const marti = statisticiGrup(antrenamente, raspunsuri, membri, '2026-12-19', { zile: [2] });
    expect(marti.antrenamente).toBe(2);
    expect(marti.zile.map((z) => z.zi)).toEqual(['marți']);
  });

  it('filtrează membrii activi și poate include organizatorii', () => {
    expect(statisticiGrup(antrenamente, raspunsuri, membri, '2026-12-19', { membri: 'activi' }).oameni).toBe(2);
    const cuOrg = statisticiGrup(antrenamente, raspunsuri, membri, '2026-12-19', { organizatori: true });
    expect(cuOrg.oameni).toBe(4);
    expect(cuOrg.topAntrenamente[0].oameni).toBe(3);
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
    expect(gol).toMatchObject({ antrenamente: 0, medie: 0, perioade: [], ceaMaiBuna: null, retentie: null });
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

  it('edițiile alese restrâng cifrele, dar revenirea se judecă pe tot istoricul', () => {
    const doar23 = statisticiEvenimente([
      r(1, 'ana@x.md', 'Ana'), r(2, 'ana@x.md', 'Ana'), r(2, 'nou@x.md'), r(3, 'ana@x.md', 'Ana'),
    ], [2, 3]);
    expect(doar23.editii.map((e) => [e.editie, e.revenire])).toEqual([[2, 1], [3, 1]]);
    expect(doar23.inscrieri).toBe(3);
    expect(doar23.oameni).toBe(2);
    expect(doar23.fideli).toEqual([{ nume: 'Ana', editii: 2 }]);
  });

  it('„au venit" rămâne gol până la primul check-in bifat', () => {
    expect(s.editii[0].prezenti).toBeNull();
    expect(s.editii[1].prezenti).toBe(1);
  });
});
