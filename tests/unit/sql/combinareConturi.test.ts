// @vitest-environment node
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { caRol, porneste, reseteaza, type BazaTest } from './db';

type Raspuns = { status?: string; error?: string; mail?: string; token?: string; user_id?: string } | null;
let db: BazaTest;
let tg: { token: string; user_id: string };
beforeAll(async () => { db = await porneste(); }, 60_000);
afterAll(async () => { await db.close(); });

const EMAIL = 'ana@example.com';
const server = <T,>(sql: string, args: unknown[]) => caRol(db, 'service_role', async () => (await db.query<{ r: T }>(sql, args)).rows[0].r);
const email = (actiune: string, token = tg.token, dovada = 'dovada', adresa = EMAIL) =>
  server<Raspuns>('select runlift.member_email_exchange($1,$2,$3,$4) r', ['attach' + actiune, token, adresa, dovada]);
const parola = (actiune: string, digest = 'hash') => server<Record<string, string>>(
  "select runlift.password_exchange($1,$2,'dovada-parola','sare',$3) r", [actiune, EMAIL, digest]);
const contulCuEmail = async () => { await parola('register'); const c = await parola('confirm'); await db.exec('delete from runlift.member_challenges'); return c; };
const intra = async (telegram: number) => {
  const { code } = await server<{ code: string }>('select public.issue_member_entry($1) r', [telegram]);
  return caRol(db, 'anon', async () => (await db.query<{ r: typeof tg }>('select runlift.member_entry($1,true) r', [code])).rows[0].r);
};
const cont = (token: string, actiune = 'read') => caRol(db, 'anon', async () =>
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (await db.query<{ r: any }>('select runlift.google_member($1,$2) r', [token, actiune])).rows[0].r);
const pune = (user: string, campuri: string) => db.query(`update runlift.member_accounts set ${campuri} where user_id=$1`, [user]);
const randuri = async () => JSON.stringify([
  (await db.query('select * from runlift.member_accounts order by user_id')).rows,
  (await db.query('select * from runlift.member_dashboards order by user_id')).rows]);
const uneste = async () => { await email(''); expect(await email('_confirm')).toEqual({ status: 'exists' }); return (await email('_combine'))!; };

beforeEach(async () => {
  await reseteaza(db);
  await db.exec(`insert into public.members(full_name,telegram_user_id,status) values('Ana Pop',501,'active'),('Ion Rusu',502,'active');
    insert into public.telegram_group_memberships(telegram_user_id,chat_id,state,observed_at,next_check_at)
      values(501,'-1','in_group',now(),now()),(502,'-1','in_group',now(),now());`);
  tg = await intra(501);
});

it('un email liber intră în cont, cu înscrierile lui, și deschide contul prin parolă și Google', async () => {
  await db.query("insert into runlift.registrations(nume,telefon,email,acord) values('Ana Pop','069000001',$1,true)", [EMAIL]);
  expect((await cont(tg.token)).events).toEqual([]);
  expect(await email('')).toEqual({ mail: 'attach' });
  expect(await email('_confirm', tg.token, 'gresit')).toEqual({ error: 'code' });
  expect(await email('_confirm')).toEqual({ status: 'added' });
  expect(await cont(tg.token)).toMatchObject({ user_id: tg.user_id, email: EMAIL, events: [{ status: 'registered' }] });
  // Codul e consumat, iar un cont cu email nu mai trece pe aici.
  expect(await email('_confirm')).toEqual({ error: 'session' });
  await db.exec("update runlift.member_challenges set sent_at=now()-interval '2 minutes'");
  expect(await parola('recover')).toEqual({ mail: 'recover' });
  expect((await parola('reset')).user_id).toBe(tg.user_id);
  expect((await server<Record<string, string>>("select runlift.google_exchange('member',$1,'g',$2) r", [crypto.randomUUID(), EMAIL])).user_id).toBe(tg.user_id);
});

it('fără acord, ambele conturi rămân neschimbate', async () => {
  await contulCuEmail();
  const inainte = await randuri();
  await email('');
  expect(await email('_confirm')).toEqual({ status: 'exists' });
  expect(await randuri()).toBe(inainte);
});

it('după acord rămâne contul cu email, cu istoricul amândurora', async () => {
  const vechi = await contulCuEmail();
  await db.query("insert into runlift.registrations(nume,telefon,email,acord) values('Ana Pop','069000001',$1,true)", [EMAIL]);
  await pune(vechi.user_id, "first_name='Anca', goal='', starts_on='2026-01-01'");
  await pune(tg.user_id, "goal='10 km', online=true, starts_on='2026-02-02'");
  await db.query('insert into runlift.member_dashboards(user_id,monthly_goal) values($1,8)', [vechi.user_id]);
  await db.query('update runlift.member_dashboards set monthly_goal=12 where user_id=$1', [tg.user_id]);
  for (const user of [vechi.user_id, tg.user_id]) {
    await db.query("insert into runlift.member_results(user_id,kind,seconds,done_on) values($1,'run_5k',1500,'2026-05-01')", [user]);
  }
  const jurnal = (user: string, zi: number, done: boolean, ore: number, nota: string) => db.query(
    `insert into runlift.member_workouts(user_id,program_key,day_index,title,done,note,effort,logged_at)
     values($1,'p',$2,'Zi',$3,$4,'3',now()-make_interval(hours=>$5))`, [user, zi, done, nota, ore]);
  // Ziua 0: terminat bate mai nou. Ziua 1: ambele terminate, câștigă cel nou. Zilele 2 și 3: câte una.
  await jurnal(vechi.user_id, 0, true, 5, 'email'); await jurnal(tg.user_id, 0, false, 1, 'telegram');
  await jurnal(vechi.user_id, 1, true, 5, 'email'); await jurnal(tg.user_id, 1, true, 1, 'telegram');
  await jurnal(vechi.user_id, 2, true, 5, 'email'); await jurnal(tg.user_id, 3, true, 1, 'telegram');
  await db.query("insert into runlift.member_answers(user_id,session_date,response) values($1,current_date+3,'yes')", [tg.user_id]);

  const unit = await uneste();
  expect(unit).toMatchObject({ status: 'combined', user_id: vechi.user_id });
  expect(await cont(unit.token!)).toMatchObject({ email: EMAIL, first_name: 'Anca', last_name: 'Pop', goal: '10 km',
    online: true, starts_on: '2026-02-02', group_status: 'approved', events: [{ status: 'registered' }] });
  const panou = await cont(unit.token!, 'dashboard');
  expect(panou).toMatchObject({ linked: true, telegram_name: 'Ana Pop', goal: 12 });
  expect(panou.results).toHaveLength(2);
  expect((await db.query('select day_index, note from runlift.member_workouts order by day_index')).rows).toEqual([
    { day_index: 0, note: 'email' }, { day_index: 1, note: 'telegram' }, { day_index: 2, note: 'email' }, { day_index: 3, note: 'telegram' }]);
  expect((await db.query('select user_id from runlift.member_answers')).rows).toEqual([{ user_id: vechi.user_id }]);
  expect((await db.query('select 1 from runlift.member_accounts')).rows).toHaveLength(1);
  await expect(cont(tg.token)).rejects.toThrow('invalid_token');
  // Botul și parola deschid acum același cont.
  expect((await intra(501)).user_id).toBe(vechi.user_id);
  expect((await parola('login')).user_id).toBe(vechi.user_id);
});

it('obiectivul și numele contului cu email au prioritate', async () => {
  const vechi = await contulCuEmail();
  await pune(vechi.user_id, "first_name='Anca', last_name='Popa', goal='HYROX'");
  await pune(tg.user_id, "goal='10 km'");
  await db.query('insert into runlift.member_dashboards(user_id,monthly_goal) values($1,5)', [vechi.user_id]);
  await db.query('update runlift.member_dashboards set monthly_goal=12 where user_id=$1', [tg.user_id]);
  const { token } = await uneste();
  expect(await cont(token!)).toMatchObject({ first_name: 'Anca', last_name: 'Popa', goal: 'HYROX' });
  expect((await cont(token!, 'dashboard')).goal).toBe(5);
});

it.each(['email', 'telegram'])('o restricție de pe contul %s trece pe contul unit', async (unde) => {
  const vechi = await contulCuEmail();
  const [restrans, celalalt] = unde === 'email' ? [vechi.user_id, tg.user_id] : [tg.user_id, vechi.user_id];
  await pune(restrans, 'group_blocked=true, online_blocked=true, events_access=false');
  await pune(celalalt, "group_status='approved', schedule_access=true, online=true");
  const { token } = await uneste();
  expect(await cont(token!)).toMatchObject({ group_status: 'none', schedule_access: false, online: false, events_access: false });
});

it('refuză alt om din Telegram și drepturile de organizator, fără să schimbe ceva', async () => {
  const vechi = await contulCuEmail();
  await db.query("insert into runlift.member_dashboards(user_id,member_id) select $1,id from public.members where telegram_user_id=502", [vechi.user_id]);
  await email('');
  let inainte = await randuri();
  for (const pas of ['_confirm', '_combine']) expect(await email(pas)).toEqual({ error: 'other_telegram' });
  expect(await randuri()).toBe(inainte);

  await db.exec('update runlift.member_dashboards set member_id=null where member_id=(select id from public.members where telegram_user_id=502)');
  for (const user of [vechi.user_id, tg.user_id]) {
    await db.query("insert into runlift.admin_users(username,password_hash,member_id) values('delegat','x',$1)", [user]);
    inainte = await randuri();
    for (const pas of ['_confirm', '_combine']) expect(await email(pas)).toEqual({ error: 'organizer' });
    expect(await randuri()).toBe(inainte);
    await db.exec("delete from runlift.admin_users where username='delegat'");
  }
});

it('codul are aceleași limite ca la parolă și cere o sesiune fără email', async () => {
  const cuEmail = await contulCuEmail();
  expect(await email('', cuEmail.token)).toEqual({ error: 'session' });
  expect(await email('', crypto.randomUUID())).toEqual({ error: 'session' });
  await email('');
  expect(await email('')).toEqual({ error: 'limit' });
  for (let i = 0; i < 5; i++) expect(await email('_confirm', tg.token, 'gresit')).toEqual({ error: 'code' });
  expect(await email('_confirm')).toEqual({ error: 'code' });
  for (let i = 0; i < 4; i++) {
    await db.exec("update runlift.member_challenges set sent_at=now()-interval '2 minutes'");
    expect(await email('')).toEqual({ mail: 'attach' });
  }
  await db.exec("update runlift.member_challenges set sent_at=now()-interval '2 minutes'");
  expect(await email('')).toEqual({ error: 'limit' });
  await db.exec("update runlift.member_challenges set sent_at=now()-interval '11 minutes'");
  expect(await email('_confirm')).toEqual({ error: 'code' });
  // Un cod cerut pentru parolă nu merge aici.
  await db.exec("update runlift.member_challenges set purpose='recover', sent_at=now(), guesses=0");
  expect(await email('_combine')).toEqual({ error: 'code' });
  for (const rol of ['anon', 'authenticated']) {
    await expect(caRol(db, rol, () => db.query("select runlift.member_email_exchange('attach',null,'a@b.ro','x')"))).rejects.toThrow('permission denied');
  }
});
