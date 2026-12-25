// @vitest-environment node
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { ADMIN_TOKEN, caRol, porneste, reseteaza, type BazaTest } from './db';

let db: BazaTest;
beforeAll(async () => { db = await porneste(); }, 60_000);
afterAll(async () => { await db.close(); });
beforeEach(async () => { await reseteaza(db); });

type Rand = { id: string; fel: string; nume: string | null; text: string | null; la: string | null; zi: string | null; antrenament: string | null; ora: string | null; total: number | null };
const noutati = (token = ADMIN_TOKEN) => caRol(db, 'anon', async () =>
  (await db.query<{ r: Rand[] }>('select runlift.admin_noutati($1) r', [token])).rows[0].r);

const ANA = 'aaaaaaaa-0000-4000-8000-000000000001';
const IER = 'bbbbbbbb-0000-4000-8000-000000000001';
const voteaza = async (raspuns: string, acumMinute: number, sursa = 'telegram') => {
  await db.query(`insert into public.attendance_log(session_id,member_id,response,source,created_at)
    values($1,$2,$3,$4,now()-make_interval(mins=>$5))`, [IER, ANA, raspuns, sursa, acumMinute]);
};
const antrenament = () => db.exec(`insert into public.members(id,full_name) values('${ANA}','Ana Pop');
  insert into public.training_sessions(id,session_date,starts_at) values('${IER}','2026-12-29','06:10');`);

it('un vot „Vin” apare cu antrenamentul lui și cu câți vin', async () => {
  await antrenament();
  await db.query(`insert into public.attendance(session_id,member_id,response) values($1,$2,'yes')`, [IER, ANA]);
  await voteaza('yes', 5);
  const [rand] = await noutati();
  expect(rand).toMatchObject({ fel: 'vine', nume: 'Ana Pop', antrenament: '2026-12-29', ora: '06:10', total: 1 });
});

it('același răspuns apăsat din nou rămâne aceeași noutate; o răzgândire e una nouă', async () => {
  await antrenament();
  await voteaza('yes', 9);
  const [prima] = await noutati();
  await voteaza('yes', 8);
  expect((await noutati()).map((r) => r.id)).toEqual([prima.id]);
  await voteaza('clear', 7);
  const dupa = await noutati();
  expect(dupa.map((r) => r.fel)).toEqual(['nu_mai_vine']);
  expect(dupa[0].id).not.toBe(prima.id);
});

it('un „Nu” simplu și o corectură făcută de organizator nu sunt noutăți', async () => {
  await antrenament();
  await voteaza('no', 9);
  await voteaza('yes', 5, 'manual');
  expect(await noutati()).toEqual([]);
});

it('părerile ajung fără text, fără oră și fără id-ul lor', async () => {
  await db.exec(`insert into public.telegram_feedback(id,feeling,topics,comment)
    values('cccccccc-0000-4000-8000-000000000001',2,'{run}','Prea devreme')`);
  const [rand] = await noutati();
  expect(rand).toMatchObject({ fel: 'parere', nume: null, text: null, la: null });
  expect(rand.zi).toMatch(/^\d{4}-\d\d-\d\d$/);
  expect(JSON.stringify(rand)).not.toMatch(/cccccccc|Prea devreme/);
});

it('înscrierea, renunțarea, lista de așteptare și răspunsul din grup se văd fiecare', async () => {
  await db.exec(`insert into runlift.registrations(nume,telefon,email,acord) values('Ion Rusu','069000001','ion@example.com',true);
    insert into runlift.registrations(nume,telefon,email,acord,renuntat_la,deleted_at) values('Dan Ceban','069000002','dan@example.com',true,now(),now());
    insert into runlift.event_waitlist(nume,telefon,email) values('Eva Lupu','069000003','eva@example.com');
    insert into runlift.event_group_answers(edition,telegram_user_id,first_name,response) values(3,71,'Mihai','yes'),(3,72,'Olga','no');`);
  const randuri = await noutati();
  expect(randuri.map((r) => `${r.fel}: ${r.nume}`).sort()).toEqual([
    'asteptare: Eva Lupu', 'inscriere: Ion Rusu', 'renunt: Dan Ceban', 'vine_eveniment: Mihai',
  ]);
  expect(JSON.stringify(randuri)).not.toMatch(/example\.com|0690000/);
});

it('ce e mai vechi de 14 zile nu mai vine, iar o cerere de acces rămâne până la răspuns', async () => {
  await db.exec(`insert into runlift.member_accounts(user_id,first_name,last_name,group_status,created_at)
    values('dddddddd-0000-4000-8000-000000000001','Nina','Munteanu','pending',now()-interval '40 days');
    insert into runlift.event_waitlist(nume,telefon,email,created_at) values('Eva Lupu','069000003','eva@example.com',now()-interval '15 days');`);
  expect((await noutati()).map((r) => r.fel)).toEqual(['cerere_grup']);
  await db.exec(`update runlift.member_accounts set group_status='approved'`);
  expect(await noutati()).toEqual([]);
});

it('fără o sesiune de admin nu se citește nimic', async () => {
  await expect(noutati('22222222-2222-2222-2222-222222222222')).rejects.toThrow('invalid_token');
});
