// @vitest-environment node
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { REGULI_IMPLICITE } from '../../../src/shared/lib/reguliRealizari';
import { ADMIN_TOKEN, caRol, porneste, reseteaza, type BazaTest } from './db';

let db: BazaTest;
beforeAll(async () => { db = await porneste(); }, 60_000);
afterAll(async () => { await db.close(); });
beforeEach(async () => {
  await reseteaza(db);
  await db.exec('update runlift.achievement_settings set revision = 0, settings = null');
});

type Raspuns = { revision: number; settings: unknown };
const citeste = () => caRol(db, 'anon', async () =>
  (await db.query<{ r: Raspuns }>('select runlift.public_achievement_settings() r')).rows[0].r);
const salveaza = (reguli: unknown, revizia = 0, token = ADMIN_TOKEN) => caRol(db, 'anon', async () =>
  (await db.query<{ r: Raspuns }>('select runlift.admin_set_achievement_settings($1,$2,$3) r', [token, revizia, JSON.stringify(reguli)])).rows[0].r);
const regula = (fel: string, prag: unknown, rest = {}) => ({ fel, prag, nume: '', urare: '', activa: true, ...rest });

it('pornește fără reguli salvate, iar cele din cod trec de verificare', async () => {
  expect(await citeste()).toEqual({ revision: 0, settings: null });
  expect(await salveaza(REGULI_IMPLICITE)).toEqual({ revision: 1, settings: REGULI_IMPLICITE });
  expect(await citeste()).toEqual({ revision: 1, settings: REGULI_IMPLICITE });
});

it('refuză o salvare făcută peste a altcuiva și una fără sesiune', async () => {
  await salveaza(REGULI_IMPLICITE);
  await expect(salveaza({ ...REGULI_IMPLICITE, active: false })).rejects.toThrow('achievement_settings_conflict');
  await expect(salveaza(REGULI_IMPLICITE, 1, '99999999-9999-9999-9999-999999999999')).rejects.toThrow('invalid_token');
  expect(await citeste()).toMatchObject({ revision: 1, settings: { active: true } });
});

it.each<[string, object[]]>([
  ['un prag de două ori', [regula('total', 10), regula('total', 10, { activa: false })]],
  ['două luni întregi', [regula('luna', 4), regula('luna', 5)]],
  ['un fel necunoscut', [regula('zile', 4)]],
  ['un prag zero', [regula('total', 0)]],
  ['un prag cu virgulă', [regula('total', 2.5)]],
  ['un prag scris ca text', [regula('serie', '4')]],
  ['o serie de o săptămână', [regula('serie', 1)]],
  ['un nume prea lung', [regula('total', 10, { nume: 'a'.repeat(61) })]],
  ['un câmp necunoscut', [regula('total', 10, { altceva: 1 })]],
  ['o regulă fără comutator', [regula('total', 10, { activa: null })]],
  ['prea multe reguli', Array.from({ length: 81 }, (_, i) => regula('total', i + 1))],
])('refuză %s', async (_, lista) => {
  await expect(salveaza({ active: true, lista })).rejects.toThrow('achievement_settings_invalid');
  expect(await citeste()).toEqual({ revision: 0, settings: null });
});

it('primește același prag la feluri diferite și o listă goală', async () => {
  const lista = [regula('total', 12), regula('serie', 12), regula('luni', 12), regula('an', 12)];
  expect(await salveaza({ active: true, lista })).toMatchObject({ settings: { lista } });
  expect(await salveaza({ active: true, lista: [] }, 1)).toMatchObject({ revision: 2 });
});
