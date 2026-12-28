import type { Inscriere, OameniDate } from '../../../src/features/admin/zones/antrenamente/oameni/api';

/** O înscriere la eveniment; emailul și telefonul vin din id, deci două înscrieri nu se ating fără să se ceară. */
export const inscriereOm = (id: string, nume: string, peste: Partial<Inscriere> = {}): Inscriere => ({
  id, nume, email: `${id}@exemplu.md`, telefon: `0690${[...id].reduce((s, c) => (s * 31 + c.charCodeAt(0)) % 100000, 7).toString().padStart(5, '0')}`,
  nastere: null, editie: 7, membru: null, din_cont: null, zi_organizator: null, ...peste,
});

/** Pentru membrii din `salaBrowser`: o pereche de confirmat, una legată și un om numai de la evenimente. */
export const oameniBrowser = (): OameniDate => ({
  inscrieri: [
    inscriereOm('i1', 'Rusu Ana', { nastere: '1994-10-18', editie: 6 }),
    inscriereOm('i2', 'Ceban Ion', { nastere: '1990-11-02', membru: 'm1' }),
    inscriereOm('i3', 'Elena Vieru', { nastere: '1988-03-29', editie: 5 }),
    inscriereOm('i4', 'Elena Vieru', { nastere: '1988-08-29', email: 'i3@exemplu.md', editie: 7 }),
  ],
  zile_grup: [{ membru: 'm2', zi: 9, luna: 10, an: null }],
  cu_urari: ['m2'],
});
