// @vitest-environment node
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { caRol, porneste, reseteaza, type BazaTest } from './db';

type Panou = {
  linked: boolean; goal: number; messages: boolean | null; telegram_name: string | null;
  upcoming: { date: string; starts_at: string; status: string; mine: string | null; coming: string[] }[];
  trainings: { date: string; came: boolean }[];
  results: { id: string; kind: string; seconds: number }[];
  link: { code: string } | null; event: { number: number } | null;
};

let db: BazaTest;
let token: string;
let user: string;
beforeAll(async () => { db = await porneste(); }, 60_000);
afterAll(async () => { await db.close(); });

const cont = async (subiect: string, email: string, grup = 'approved') => {
  const { rows: [{ r }] } = await caRol(db, 'service_role', () => db.query<{ r: { token: string; user_id: string } }>(
    "select runlift.google_exchange('member',$1,$2,$3) r", [crypto.randomUUID(), subiect, email]));
  await db.query('update runlift.member_accounts set group_status=$2, schedule_access=$3 where user_id=$1',
    [r.user_id, grup, grup === 'approved']);
  return r;
};
const panou = (actiune = 'dashboard', date = {}, t = token) => caRol(db, 'anon', async () =>
  (await db.query<{ r: Panou }>('select runlift.google_member($1,$2,$3) r', [t, actiune, JSON.stringify(date)])).rows[0].r);
const leaga = (cod: string, telegram: number, confirma = true) => caRol(db, 'service_role', async () =>
  (await db.query<{ r: { status: string; email?: string } }>('select public.link_member_account($1,$2,$3) r', [cod, telegram, confirma])).rows[0].r);
const leagaAna = async () => { await leaga((await panou('dash_link')).link!.code, 501); };

beforeEach(async () => {
  await reseteaza(db);
  // Antrenament în fiecare zi, spre miezul nopții: mereu există următoarele cinci.
  await db.exec(`insert into public.bot_config(id,enabled,poll_days,training_time,location) values(1,true,'{0,1,2,3,4,5,6}','23:59','Parc');
    insert into public.members(full_name,telegram_user_id,status) values('Ana Pop',501,'active'),('Ion Rusu',502,'active');`);
  ({ token, user_id: user } = await cont('unu', 'ana@example.com'));
});

it('leagă contul doar după confirmare, cu un cod de unică folosință', async () => {
  expect(await panou()).toMatchObject({ linked: false, trainings: [], goal: 8 });
  const { code } = (await panou('dash_link')).link!;
  expect(await leaga(code, 999, false)).toEqual({ status: 'not_member' });
  expect(await leaga(code, 501, false)).toEqual({ status: 'confirm', email: 'an***@example.com' });
  expect((await panou()).linked).toBe(false);
  expect(await leaga(code, 501)).toEqual({ status: 'linked' });
  // Apăsarea dublă a aceluiași om rămâne reușită; pentru altcineva codul e consumat.
  expect(await leaga(code, 501)).toEqual({ status: 'linked' });
  expect(await leaga(code, 502)).toEqual({ status: 'expired' });
  expect(await panou()).toMatchObject({ linked: true, telegram_name: 'Ana Pop', messages: false });

  const alt = await cont('doi', 'ion@example.com');
  const cod2 = (await panou('dash_link', {}, alt.token)).link!.code;
  expect(await leaga(cod2, 501)).toEqual({ status: 'taken' });
  await db.exec("update runlift.member_link_codes set expires_at=now()");
  expect(await leaga(cod2, 502)).toEqual({ status: 'expired' });
  // După deconectare, butonul vechi din bot nu mai leagă contul la loc.
  await panou('dash_unlink');
  expect(await leaga(code, 501)).toEqual({ status: 'expired' });
  await expect(caRol(db, 'anon', () => db.query("select public.link_member_account('x',1,true)"))).rejects.toThrow('permission denied');
});

it('ține răspunsul până apare rândul zilei, apoi îl mută în prezențe', async () => {
  const zile = (await panou()).upcoming;
  expect(zile).toHaveLength(5);
  const [prima, aDoua] = zile;
  await expect(panou('dash_answer', { date: prima.date, response: 'yes' })).rejects.toThrow('link_required');
  await leagaAna();
  await panou('dash_answer', { date: aDoua.date, response: 'yes' });
  const dupa = await panou('dash_answer', { date: prima.date, response: 'yes' });
  expect(dupa.upcoming[0]).toMatchObject({ mine: 'yes', coming: ['Ana'] });
  expect((await db.query('select 1 from public.training_sessions')).rows).toHaveLength(0);

  // Un rând mai târziu nu șterge răspunsurile zilelor dinaintea lui.
  await db.query('insert into public.training_sessions(session_date,starts_at) values($1,$2)', [aDoua.date, '23:59']);
  expect((await panou()).upcoming.slice(0, 2).map(z => z.mine)).toEqual(['yes', 'yes']);
  const { rows } = await db.query('select response, is_first_training from public.attendance');
  expect(rows).toEqual([{ response: 'yes', is_first_training: true }]);
  expect((await db.query('select source from public.attendance_log')).rows).toEqual([{ source: 'site' }]);

  // Cu sondajul în grup, schimbarea răspunsului cere redesenarea lui.
  await db.query('update public.training_sessions set poll_message_id=7');
  expect((await panou('dash_answer', { date: aDoua.date, response: 'no' })).upcoming[1]).toMatchObject({ mine: 'no', coming: [] });
  expect((await db.query('select poll_stale from public.training_sessions')).rows).toEqual([{ poll_stale: true }]);
});

it('refuză răspunsul la un antrenament anulat, în afara programului sau fără grup', async () => {
  await leagaAna();
  const [prima] = (await panou()).upcoming;
  await db.query("insert into public.training_sessions(session_date,starts_at,status) values($1,'23:59','cancelled')", [prima.date]);
  expect((await panou()).upcoming[0].status).toBe('cancelled');
  await expect(panou('dash_answer', { date: prima.date, response: 'yes' })).rejects.toThrow('training_unavailable');
  await expect(panou('dash_answer', { date: '2020-01-01', response: 'yes' })).rejects.toThrow('training_unavailable');
  await db.query("update runlift.member_accounts set group_status='none', schedule_access=false where user_id=$1", [user]);
  expect((await panou()).upcoming).toEqual([]);
  await expect(panou('dash_answer', { date: prima.date, response: 'yes' })).rejects.toThrow('group_required');
});

it('arată prezențele mele și păstrează legătura la unirea persoanelor', async () => {
  await leagaAna();
  await db.exec(`insert into public.training_sessions(session_date,status) values('2026-01-06','scheduled'),('2026-01-08','scheduled'),('2026-01-13','cancelled');
    insert into public.attendance(session_id,member_id,response) select s.id,m.id,'yes' from public.training_sessions s, public.members m
      where s.session_date in ('2026-01-06','2026-01-13') and m.telegram_user_id=501;`);
  const asteptat = [{ date: '2026-01-06', came: true }, { date: '2026-01-08', came: false }];
  expect((await panou()).trainings).toEqual(asteptat);
  await db.exec(`select public.merge_members((select id from public.members where telegram_user_id=502),(select id from public.members where telegram_user_id=501))`);
  expect(await panou()).toMatchObject({ linked: true, telegram_name: 'Ion Rusu', trainings: asteptat });
  expect((await panou('dash_messages', { on: true })).messages).toBe(true);
  expect(await panou('dash_unlink')).toMatchObject({ linked: false, trainings: [] });
});

it('obiectivul și rezultatele sunt private și validate', async () => {
  expect((await panou('dash_goal', { goal: 10 })).goal).toBe(10);
  await expect(panou('dash_goal', { goal: 0 })).rejects.toThrow();
  const r = await panou('dash_result_add', { kind: 'run_5k', seconds: 1500, done_on: '2026-01-10' });
  expect(r.results).toMatchObject([{ kind: 'run_5k', seconds: 1500 }]);
  await expect(panou('dash_result_add', { kind: 'altceva', seconds: 1, done_on: '2026-01-10' })).rejects.toThrow();
  await expect(panou('dash_result_add', { kind: 'run_5k', seconds: 1, done_on: '2999-01-10' })).rejects.toThrow('date_invalid');
  const alt = await cont('doi', 'ion@example.com', 'none');
  expect((await panou('dashboard', {}, alt.token)).results).toEqual([]);
  await panou('dash_result_delete', { id: r.results[0].id }, alt.token);
  expect((await panou()).results).toHaveLength(1);
  expect((await panou('dash_result_delete', { id: r.results[0].id })).results).toEqual([]);
  await expect(panou('dash_altceva')).rejects.toThrow('action_invalid');
});

it('răspunsul de pe site pornește mesajul privat și intră în cronologia din admin', async () => {
  await leagaAna();
  await panou('dash_messages', { on: true });
  const [prima] = (await panou()).upcoming;
  await db.query('insert into public.training_sessions(session_date,starts_at) values($1,$2)', [prima.date, '23:59']);
  await panou('dash_answer', { date: prima.date, response: 'yes' });
  const { rows } = await caRol(db, 'service_role', () => db.query<{ r: object }>("select runlift.claim_training_dm('-100',null,null) r"));
  expect(rows[0].r).toMatchObject({ recipient: '501', kind: 'confirmation' });
  const sesiune = (await db.query<{ id: string }>('select id from public.training_sessions')).rows[0].id;
  const def = (await db.query<{ d: string }>("select pg_get_functiondef('runlift.admin_sala_voturi'::regproc) d")).rows[0].d;
  expect(def).toContain("'site'");
  expect((await db.query('select source, telegram_user_id::text from public.attendance_log where session_id=$1', [sesiune])).rows)
    .toEqual([{ source: 'site', telegram_user_id: '501' }]);
});

it('cine a ieșit din grupul Telegram nu vede cine vine și nu poate răspunde', async () => {
  await leagaAna();
  const [prima, aDoua] = (await panou()).upcoming;
  await panou('dash_answer', { date: aDoua.date, response: 'yes' });
  await db.exec("insert into public.telegram_group_memberships(telegram_user_id,chat_id,state) values(501,'-100','kicked')");
  expect(await panou()).toMatchObject({ left_group: true, upcoming: [] });
  await expect(panou('dash_answer', { date: prima.date, response: 'yes' })).rejects.toThrow('group_required');
  // Nici răspunsul dat înainte nu mai ajunge în sondaj.
  await db.query('insert into public.training_sessions(session_date,starts_at) values($1,$2)', [aDoua.date, '23:59']);
  expect((await db.query('select 1 from public.attendance')).rows).toEqual([]);
});
