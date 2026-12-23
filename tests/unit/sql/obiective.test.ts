// @vitest-environment node
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { ADMIN_TOKEN, caRol, porneste, reseteaza, type BazaTest } from './db';

let db: BazaTest;
beforeAll(async () => { db = await porneste(); }, 60_000);
afterAll(async () => { await db.close(); });

const ANA = 601, EMAIL = 'ana@example.com';
type Obiectiv = { id: string; text: string; achieved_at: string | null; reply: string | null; reply_to: string | null; reply_by: string | null };
type Om = { person: string; name: string; member_id: string | null; came: number | null; goals: Obiectiv[] };
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const cheama = (sql: string, args: unknown[] = [], rol = 'anon') => caRol(db, rol, async () => (await db.query<{ r: any }>(`select runlift.${sql} r`, args)).rows[0].r);
const intra = async () => {
  const { code } = await caRol(db, 'service_role', async () => (await db.query<{ r: { code: string } }>('select public.issue_member_entry($1) r', [ANA])).rows[0].r);
  return cheama('member_entry($1,true)', [code]) as Promise<{ token: string; user_id: string }>;
};
const cont = (token: string, actiune = 'dashboard', date: object = {}) => cheama('google_member($1,$2,$3)', [token, actiune, JSON.stringify(date)]);
const schimba = async (token: string, date: object) => (await cont(token, 'dash_goals', date)).goals as Obiectiv[];
const lista = async (token: string) => (await cont(token, 'read')).goal as string;
const admin = () => cheama('admin_goals($1)', [ADMIN_TOKEN]) as Promise<Om[]>;
const raspunde = (o: Obiectiv, text: string | null, vazut = o.text) => cheama('admin_goal_reply($1,$2,$3,$4)', [ADMIN_TOKEN, o.id, vazut, text]) as Promise<Om[]>;
const spuneBotului = (obiectiv: string | null) => db.query(`insert into public.telegram_member_profiles(telegram_user_id,display_name,training_goal)
  values(${ANA},'Ana',$1) on conflict (telegram_user_id) do update set training_goal=excluded.training_goal`, [obiectiv]);
const vesti = async () => (await db.query<{ telegram_user_id: number; action: string }>('select telegram_user_id, action from runlift.member_access_notices')).rows;
const texte = (o: Obiectiv[]) => o.map(({ text }) => text);

beforeEach(async () => {
  await reseteaza(db);
  await db.exec(`insert into public.members(full_name,telegram_user_id,status) values('Ana Pop',${ANA},'active');
    insert into public.telegram_group_memberships(telegram_user_id,chat_id,state,observed_at,next_check_at) values(${ANA},'-1','in_group',now(),now());`);
});

it('obiectivul spus botului primește răspuns, iar contul deschis mai târziu le preia pe amândouă', async () => {
  await spuneBotului('Primii  5 km\nfără pauză');
  const [ana] = await admin();
  expect(ana).toMatchObject({ name: 'Ana Pop', came: 0, goals: [{ text: 'Primii 5 km fără pauză', reply: null }] });
  await raspunde(ana.goals[0], ' Începe cu 3 km. ');
  expect(await vesti()).toEqual([{ telegram_user_id: ANA, action: 'goal_reply' }]);
  const { token } = await intra();
  expect((await cont(token)).goals).toMatchObject([{ text: 'Primii 5 km fără pauză', reply: 'Începe cu 3 km.', reply_by: 'Operator' }]);
  expect(await lista(token)).toBe('Primii 5 km fără pauză');
  expect(await admin()).toHaveLength(1);
});

it('din cont se adaugă, se schimbă, se ating și se șterg', async () => {
  const { token } = await intra();
  await schimba(token, { op: 'add', text: 'HYROX' });
  await schimba(token, { op: 'add', text: 'HYROX' });
  const [hyrox, tractiuni] = await schimba(token, { op: 'add', text: ' 10  tracțiuni ' });
  expect(await lista(token)).toBe('HYROX\n10 tracțiuni');
  await schimba(token, { op: 'edit', id: hyrox.id, text: 'HYROX la dublu' });
  expect(texte(await schimba(token, { op: 'achieve', id: tractiuni.id }))).toEqual(['HYROX la dublu', '10 tracțiuni']);
  expect(await lista(token)).toBe('HYROX la dublu');
  await schimba(token, { op: 'reopen', id: tractiuni.id });
  expect(await lista(token)).toBe('HYROX la dublu\n10 tracțiuni');
  expect(texte(await schimba(token, { op: 'delete', id: hyrox.id }))).toEqual(['10 tracțiuni']);
  await expect(schimba(token, { op: 'add', text: '  ' })).rejects.toThrow();
  await expect(schimba(token, { op: 'add', text: 'a'.repeat(395) })).rejects.toThrow();
  await expect(schimba(token, { op: 'altceva' })).rejects.toThrow('action_invalid');
  expect(await lista(token)).toBe('10 tracțiuni');
});

it('nimeni nu poate schimba obiectivul altuia', async () => {
  await db.exec(`insert into runlift.member_accounts(user_id,member_email,goal) values('00000000-0000-0000-0000-0000000000aa','ion@example.com','Maraton')`);
  const [{ id }] = (await db.query<{ id: string }>('select id from runlift.member_goals')).rows;
  const { token } = await intra();
  for (const op of ['edit', 'delete', 'achieve']) await schimba(token, { op, id, text: 'x' });
  expect((await db.query('select text, achieved_at from runlift.member_goals')).rows).toEqual([{ text: 'Maraton', achieved_at: null }]);
});

it('formularul vechi păstrează răspunsul la reformulare, iar profilul fără obiective nu le golește', async () => {
  const { token } = await intra();
  const nume = { first_name: 'Ana', last_name: 'Pop' };
  await cont(token, 'profile', { ...nume, goal: 'Unu\r\nDoi' });
  const [unu] = (await admin())[0].goals;
  await raspunde(unu, 'Bravo');
  await cont(token, 'profile', { ...nume, goal: 'Unu și jumătate\nDoi' });
  expect((await cont(token)).goals).toMatchObject([{ id: unu.id, text: 'Unu și jumătate', reply: 'Bravo', reply_to: 'Unu' }, { text: 'Doi' }]);
  await cont(token, 'profile', nume);
  expect(await lista(token)).toBe('Unu și jumătate\nDoi');
  await cont(token, 'profile', { ...nume, goal: 'Doi' });
  expect(texte((await cont(token)).goals)).toEqual(['Doi']);
});

it('/profil din bot schimbă obiectivul din cont fără să atingă restul', async () => {
  await spuneBotului('5 km');
  const { token } = await intra();
  await schimba(token, { op: 'add', text: 'HYROX' });
  await spuneBotului('10 km');
  expect(await lista(token)).toBe('10 km\nHYROX');
  await spuneBotului(null);
  expect(await lista(token)).toBe('HYROX');
  await spuneBotului('Maraton');
  expect(await lista(token)).toBe('HYROX\nMaraton');
  // Fără loc în cont, obiectivul rămâne pe omul din Telegram, dar organizatorii îl văd lângă celelalte.
  await spuneBotului('m'.repeat(400));
  expect(await lista(token)).toBe('HYROX\nMaraton');
  expect((await admin()).map((om) => om.goals.length)).toEqual([3]);
});

it('răspunsul: refuză un obiectiv schimbat, nu anunță corecturile și se poate șterge', async () => {
  const { token } = await intra();
  const [o] = await schimba(token, { op: 'add', text: 'HYROX' });
  await raspunde(o, 'Prima variantă');
  await db.exec('delete from runlift.member_access_notices');
  expect((await raspunde(o, 'A doua'))[0].goals[0].reply).toBe('A doua');
  expect(await vesti()).toEqual([]);
  await schimba(token, { op: 'edit', id: o.id, text: 'HYROX dublu' });
  await expect(raspunde(o, 'Târziu')).rejects.toThrow('goal_changed');
  await raspunde(o, 'Pentru dublu', 'HYROX dublu');
  expect(await vesti()).toHaveLength(1);
  expect((await raspunde(o, ' ', 'HYROX dublu'))[0].goals[0]).toMatchObject({ reply: null, reply_by: null });
  await expect(cheama('admin_goals($1)', [crypto.randomUUID()])).rejects.toThrow('invalid_token');
  await expect(cheama('admin_goal_reply($1,$2,$3,$4)', [crypto.randomUUID(), o.id, 'HYROX dublu', 'x'])).rejects.toThrow('invalid_token');
});

it('numele organizatorului nu arată niciodată adresa lui, iar cine a ieșit din grup nu mai apare', async () => {
  const { token } = await intra();
  const [o] = await schimba(token, { op: 'add', text: 'HYROX' });
  await db.exec("update runlift.admin_users set username='vlad@example.com'");
  expect((await raspunde(o, 'Da'))[0].goals[0].reply_by).toBe('Un organizator');
  await db.exec("update public.telegram_group_memberships set state='left'");
  expect(await admin()).toEqual([]);
});

it('la unirea conturilor, obiectivele trec cu răspunsurile lor', async () => {
  const { token, user_id } = await intra();
  const [o] = await schimba(token, { op: 'add', text: 'HYROX' });
  await raspunde(o, 'Hai!');
  await db.exec(`insert into runlift.member_accounts(user_id,member_email) values('00000000-0000-0000-0000-0000000000bb','${EMAIL}');
    insert into runlift.member_challenges(email,proof,purpose,sent_at) values('${EMAIL}','p','attach',now())`);
  const unit = await cheama('member_email_exchange($1,$2,$3,$4)', ['attach_combine', token, EMAIL, 'p'], 'service_role');
  expect(unit).toMatchObject({ status: 'combined' });
  expect(unit.user_id).not.toBe(user_id);
  expect((await cont(unit.token)).goals).toMatchObject([{ id: o.id, text: 'HYROX', reply: 'Hai!' }]);
});

it('migrarea preia ce există și, rulată din nou, nu readuce ce s-a șters', async () => {
  const sql = readFileSync(resolve(__dirname, '../../../supabase/sql/supabase-migration-obiective-raspunsuri.sql'), 'utf8');
  await spuneBotului('5 km');
  const { token } = await intra();
  await schimba(token, { op: 'add', text: 'HYROX' });
  await db.exec('delete from runlift.member_goals');
  await db.exec(sql);
  expect(texte((await cont(token)).goals)).toEqual(['5 km', 'HYROX']);
  await schimba(token, { op: 'delete', id: (await cont(token)).goals[0].id });
  await db.exec(sql);
  expect(await lista(token)).toBe('HYROX');
});
