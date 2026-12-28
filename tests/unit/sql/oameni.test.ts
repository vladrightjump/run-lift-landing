// @vitest-environment node
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import type { OameniDate } from '../../../src/features/admin/zones/antrenamente/oameni/api';
import { ADMIN_TOKEN, caRol, porneste, reseteaza, type BazaTest } from './db';

let db: BazaTest;
beforeAll(async () => { db = await porneste(); }, 60_000);
afterAll(async () => { await db.close(); });

const ANA = 'aaaaaaaa-0000-4000-8000-000000000001';
const ION = 'aaaaaaaa-0000-4000-8000-000000000002';
const I1 = 'bbbbbbbb-0000-4000-8000-000000000001';
const I2 = 'bbbbbbbb-0000-4000-8000-000000000002';
const STRAIN = '99999999-9999-4999-8999-999999999999';

beforeEach(async () => {
  await reseteaza(db);
  await db.exec(`insert into public.members(id,full_name,telegram_user_id) values('${ANA}','Ana',501),('${ION}','Ion',502);
    insert into public.telegram_birthday_preferences(telegram_user_id,day,month,source) values(501,2,5,'manual'),(502,null,null,null);
    insert into runlift.registrations(id,nume,telefon,email,acord,data_nasterii) values
      ('${I1}','Ana Rusu','069000001','Ana@Exemplu.md',true,'1990-05-02'),('${I2}','Ion Ceban','069000002','ion@exemplu.md',true,null);`);
});

const citeste = (token = ADMIN_TOKEN) => caRol(db, 'anon', async () =>
  (await db.query<{ r: OameniDate }>('select runlift.admin_oameni($1) r', [token])).rows[0].r);
const leaga = (inscrieri: (string | null)[], membru: string, token = ADMIN_TOKEN) => caRol(db, 'anon', () =>
  db.query('select runlift.admin_leaga_inscrieri($1,$2,$3)', [token, inscrieri, membru]));
const dezleaga = (inscrieri: string[], membru: string, token = ADMIN_TOKEN) => caRol(db, 'anon', () =>
  db.query('select runlift.admin_dezleaga_inscrieri($1,$2,$3)', [token, inscrieri, membru]));
const legaturi = async () => Object.fromEntries((await citeste()).inscrieri.map((i) => [i.id, i.membru]));

it('întoarce înscrierile active și zilele de naștere din Telegram', async () => {
  await db.query('update runlift.registrations set deleted_at=now() where id=$1', [I2]);
  expect(await citeste()).toEqual({
    inscrieri: [{ id: I1, nume: 'Ana Rusu', telefon: '069000001', email: 'ana@exemplu.md', nastere: '1990-05-02', editie: 7, membru: null, din_cont: null, zi_organizator: null }],
    zile_grup: [{ membru: ANA, zi: 2, luna: 5, an: null }],
    cu_urari: [],
  });
});

it('leagă, dezleagă și scrie în jurnal cine a făcut-o', async () => {
  await leaga([I1, I2], ANA);
  await leaga([I1], ANA);
  expect(await legaturi()).toEqual({ [I1]: ANA, [I2]: ANA });
  await dezleaga([I2], ANA);
  expect(await legaturi()).toEqual({ [I1]: ANA, [I2]: null });
  const { rows } = await db.query<{ tip: string; admin: string; membru: string }>(`select tip, detaliu->>'admin' admin, detaliu->>'membru' membru from runlift.admin_events where tip like 'sala_oameni%' order by created_at`);
  expect(rows.map((r) => r.tip)).toEqual(['sala_oameni_legare', 'sala_oameni_legare', 'sala_oameni_dezlegare']);
  expect(rows[2]).toMatchObject({ admin: 'operator', membru: ANA });
});

it('nu ia o înscriere legată de altcineva și nu salvează pe jumătate', async () => {
  await leaga([I1], ANA);
  await expect(leaga([I2, I1], ION)).rejects.toThrow('inscriere_legata');
  expect(await legaturi()).toEqual({ [I1]: ANA, [I2]: null });
});

it('nu șterge legătura făcută între timp de alt organizator', async () => {
  await leaga([I1], ION);
  await expect(dezleaga([I1], ANA)).rejects.toThrow('inscriere_legata');
  expect(await legaturi()).toEqual({ [I1]: ION, [I2]: null });
});

it('refuză o sesiune falsă, un membru sau o înscriere care nu există', async () => {
  await expect(citeste(STRAIN)).rejects.toThrow('invalid_token');
  await expect(leaga([I1], ANA, STRAIN)).rejects.toThrow('invalid_token');
  await expect(dezleaga([I1], ANA, STRAIN)).rejects.toThrow('invalid_token');
  await expect(leaga([I1], STRAIN)).rejects.toThrow('membru_inexistent');
  for (const lista of [[], [I1, STRAIN], [null]]) await expect(leaga(lista, ANA)).rejects.toThrow('inscriere_inexistenta');
  await db.query('update runlift.registrations set deleted_at=now() where id=$1', [I1]);
  await expect(leaga([I1], ANA)).rejects.toThrow('inscriere_inexistenta');
});

it('recunoaște formularul trimis din contul legat de Telegram', async () => {
  await db.exec(`insert into auth.users(id) values('${STRAIN}') on conflict do nothing;
    insert into runlift.member_accounts(user_id,member_email) values('${STRAIN}','alta@exemplu.md');
    insert into runlift.member_dashboards(user_id,member_id) values('${STRAIN}','${ION}');
    insert into runlift.member_event_signups(user_id,edition,email) values('${STRAIN}',7,'ion@exemplu.md');`);
  expect((await citeste()).inscrieri.map((i) => i.din_cont)).toEqual([null, ION]);
});

it('la unirea a doi membri, înscrierile trec pe cel păstrat; ștergerea unui membru șterge legătura', async () => {
  await leaga([I1], ION);
  await caRol(db, 'anon', () => db.query('select runlift.admin_sala_uneste($1,$2,$3)', [ADMIN_TOKEN, ANA, ION]));
  expect(await legaturi()).toEqual({ [I1]: ANA, [I2]: null });
  await db.query('delete from public.members where id=$1', [ANA]);
  expect(await legaturi()).toEqual({ [I1]: null, [I2]: null });
});

it('nimeni nu citește tabelul direct', async () => {
  for (const rol of ['anon', 'authenticated']) for (const tabel of ['registration_members', 'registration_birthdays']) {
    await expect(caRol(db, rol, () => db.query(`select * from runlift.${tabel}`))).rejects.toThrow('permission denied');
  }
});

const dinFisa = async (membru: string | null) => {
  const z = (await citeste()).zile_grup.find((g) => g.membru === membru);
  return z ? { zi: z.zi, luna: z.luna, an: z.an } : null;
};
const scrieZiua = async (inscrieri: string[], membru: string | null, zi: (number | null)[], token = ADMIN_TOKEN, era?: unknown) => {
  // De obicei ecranul arată data din fișă; `era` pune una veche.
  const vazuta = era === undefined ? await dinFisa(membru) : era;
  return caRol(db, 'anon', () =>
    db.query('select runlift.admin_oameni_zi_nastere($1,$2,$3,$4,$5,$6,$7)', [token, inscrieri, membru, vazuta && JSON.stringify(vazuta), ...zi]));
};
const GOL = [null, null, null];
const preferinte = async (telegramId: number) => (await db.query(
  `select day, month, birth_date::text, source, enabled, import_blocked from public.telegram_birthday_preferences where telegram_user_id=$1`, [telegramId])).rows[0];

it('salvează ziua unui membru în fișa lui, fără să pornească urările', async () => {
  await scrieZiua([], ION, [29, 2, 1992]);
  expect(await preferinte(502)).toEqual({ day: 29, month: 2, birth_date: '1992-02-29', source: 'manual', enabled: false, import_blocked: false });
  // Aceeași zi, fără an: anul se șterge.
  await scrieZiua([], ION, [29, 2, null]);
  expect(await preferinte(502)).toMatchObject({ day: 29, birth_date: null });
  await db.exec('update public.telegram_birthday_preferences set enabled=true where telegram_user_id=502');
  await scrieZiua([], ION, [3, 4, 1992]);
  const citit = await citeste();
  expect(citit.zile_grup).toContainEqual({ membru: ION, zi: 3, luna: 4, an: 1992 });
  expect(citit.cu_urari).toEqual([ION]);
  await scrieZiua([], ION, GOL);
  expect((await citeste()).zile_grup.map((z) => z.membru)).toEqual([ANA]);
});

it('data unui participant stă lângă înscrieri și trece în fișă după legare', async () => {
  const note = async () => (await citeste()).inscrieri.map((i) => i.zi_organizator);
  await scrieZiua([I1, I2], null, [1, 2, null]);
  await scrieZiua([I2], null, [3, 4, 1980]);
  expect(await note()).toEqual([{ zi: 1, luna: 2, an: null }, { zi: 3, luna: 4, an: 1980 }]);
  expect((await db.query<{ d: string }>(`select data_nasterii::text d from runlift.registrations where id='${I1}'`)).rows[0].d).toBe('1990-05-02');
  await leaga([I2], ION);
  // O dată de lângă înscriere se șterge fără să oprească preluarea din Telegram.
  await scrieZiua([I2], ION, GOL);
  expect(await note()).toEqual([{ zi: 1, luna: 2, an: null }, null]);
  expect(await preferinte(502)).toMatchObject({ day: null, import_blocked: false });
  await scrieZiua([I2], ION, [5, 6, 1981]);
  expect(await note()).toEqual([{ zi: 1, luna: 2, an: null }, null]);
  expect(await preferinte(502)).toMatchObject({ day: 5, month: 6, birth_date: '1981-06-05' });
});

it('un membru fără Telegram își ține data lângă înscrieri', async () => {
  await db.query('update public.members set telegram_user_id=null where id=$1', [ION]);
  await expect(scrieZiua([], ION, [1, 2, null])).rejects.toThrow('fara_telegram');
  await leaga([I2], ION);
  await scrieZiua([I2], ION, [1, 2, null]);
  expect((await citeste()).inscrieri.map((i) => i.zi_organizator)).toEqual([null, { zi: 1, luna: 2, an: null }]);
});

it('refuză date care nu există, legături schimbate și sesiuni false', async () => {
  for (const zi of [[30, 2, null], [29, 2, 1991], [1, null, null], [null, null, 1990], [1, 1, 2100], [1, 1, 1899], [0, 1, null]]) {
    await expect(scrieZiua([I1], null, zi), String(zi)).rejects.toThrow('birthday_invalid');
  }
  await expect(scrieZiua([I1], null, [1, 2, null], STRAIN)).rejects.toThrow('invalid_token');
  await expect(scrieZiua([I1], STRAIN, [1, 2, null])).rejects.toThrow('membru_inexistent');
  for (const lista of [[], [STRAIN], [I1, STRAIN]]) await expect(scrieZiua(lista, null, [1, 2, null])).rejects.toThrow('inscriere_inexistenta');
  await leaga([I1], ION);
  await expect(scrieZiua([I1], null, [1, 2, null])).rejects.toThrow('inscriere_legata');
  await expect(scrieZiua([I1], ANA, [1, 2, null])).rejects.toThrow('inscriere_legata');
});

it('un ecran vechi nu scrie peste data membrului și nu urmează o legătură scoasă', async () => {
  await leaga([I1], ANA);
  // Membrul și-a scris singur ziua după ce s-a încărcat ecranul.
  for (const zi of [GOL, [9, 9, null]]) await expect(scrieZiua([I1], ANA, zi, ADMIN_TOKEN, null)).rejects.toThrow('zi_schimbata');
  await expect(scrieZiua([I1], ANA, GOL, ADMIN_TOKEN, { zi: 2, luna: 5, an: 1990 })).rejects.toThrow('zi_schimbata');
  await dezleaga([I1], ANA);
  await expect(scrieZiua([I1], ANA, [9, 9, null])).rejects.toThrow('inscriere_legata');
  expect(await preferinte(501)).toMatchObject({ day: 2, month: 5 });
  // O înscriere nouă, încă nelegată, nu oprește salvarea.
  await leaga([I1], ANA);
  await scrieZiua([I1, I2], ANA, [9, 9, null]);
  expect(await preferinte(501)).toMatchObject({ day: 9, month: 9 });
});
