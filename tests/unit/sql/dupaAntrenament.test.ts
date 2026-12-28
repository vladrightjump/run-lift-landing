// @vitest-environment node
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { ADMIN_TOKEN, caRol, porneste, reseteaza, type BazaTest } from './db';

let db: BazaTest;
beforeAll(async () => { db = await porneste(); }, 60_000);
afterAll(async () => { await db.close(); });

const ANA = 601, ION = 602;
const AZI = '01111111-1111-1111-1111-111111111111';
const VECHI = '02222222-2222-2222-2222-222222222222';
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const cheama = (sql: string, args: unknown[] = [], rol = 'anon') => caRol(db, rol, async () => (await db.query<{ r: any }>(`select runlift.${sql} r`, args)).rows[0].r);
const bot = (sql: string, args: unknown[] = []) => cheama(sql, args, 'service_role');
const raspunde = async (om: number, efort: number, sesiune = AZI) =>
  (await bot('telegram_training_answer($1,$2,$3,null)', [om, sesiune, efort])).status;
const admin = () => cheama('admin_training_feedback($1)', [ADMIN_TOKEN]);
const memberId = async (telegram: number) => (await db.query<{ id: string }>('select id from public.members where telegram_user_id=$1', [telegram])).rows[0].id;
const intra = async () => {
  const { code } = await caRol(db, 'service_role', async () => (await db.query<{ r: { code: string } }>('select public.issue_member_entry($1) r', [ANA])).rows[0].r);
  return (await cheama('member_entry($1,true)', [code])).token as string;
};
const cont = (token: string, actiune = 'dashboard', date: object = {}) => cheama('google_member($1,$2,$3)', [token, actiune, JSON.stringify(date)]);
/** Mută antrenamentul de azi ca să fi început acum `minute`. */
const inceputAcum = (minute: number) => db.exec(`update public.training_sessions set session_date=x.d::date, starts_at=x.d::time
  from (select (now()-interval '${minute} minutes') at time zone 'Europe/Chisinau' d) x where id='${AZI}'`);

beforeEach(async () => {
  await reseteaza(db);
  await db.exec(`insert into public.bot_config(id,training_feedback) values(1,true) on conflict (id) do update set enabled=true, training_feedback=true, training_feedback_all=true;
    insert into public.members(full_name,telegram_user_id) values('Ana Pop',${ANA}),('Ion Rusu',${ION});
    insert into public.telegram_group_memberships(telegram_user_id,chat_id,state,observed_at,next_check_at)
      values(${ANA},'-1','in_group',now(),now()),(${ION},'-1','in_group',now(),now());
    insert into public.training_sessions(id,session_date,starts_at,location) values
      ('${AZI}',runlift.sala_azi(),'06:10','Parc'),('${VECHI}',runlift.sala_azi()-30,'06:10','Parc');
    insert into public.attendance(session_id,member_id,response) select s.id,m.id,'yes' from public.training_sessions s, public.members m;
    insert into runlift.training_asks(session_id,member_id) select s.id,m.id from public.training_sessions s, public.members m;`);
  await inceputAcum(130);
});

const laOra = async (ora: string) => (await db.query<{ due: string }>(
  `select to_char(runlift.training_question_due('2026-10-06',$1) at time zone 'Europe/Chisinau','DD HH24:MI') due`, [ora])).rows[0].due;

it('întrebarea vine la două ore de la start, iar seara târziu așteaptă dimineața', async () => {
  expect(await Promise.all(['06:10', '19:00', '19:30', '22:30'].map(laOra))).toEqual(['06 08:10', '06 21:00', '07 08:30', '07 08:30']);
});

/** Fără regula de seară, ca testul să nu depindă de ora la care rulează. */
const faraSeara = async (test: () => Promise<void>) => {
  const regula = (await db.query<{ f: string }>(`select pg_get_functiondef('runlift.training_question_due(date,time)'::regprocedure) f`)).rows[0].f;
  await db.exec(`create or replace function runlift.training_question_due(p_date date, p_time time) returns timestamptz language sql stable set search_path to ''
    as $$ select runlift.training_start(p_date,p_time)+interval '2 hours' $$`);
  try { await test(); } finally { await db.exec(regula); }
};
const intreaba = () => bot('claim_training_ask()');
const peRand = async () => {
  const oameni: number[] = [];
  for (let om = await intreaba(); om; om = await intreaba()) oameni.push(Number(om.telegram));
  return oameni.sort();
};
const cheamaIn = (sql: string, ...args: unknown[]) => cheama(sql, [ADMIN_TOKEN, ...args]);
const automat = (pornit: boolean, oameni: string[] | null) => cheamaIn('admin_training_auto($1,$2,$3)', pornit, oameni);

it('automat: întreabă în privat, o singură dată, pe cei care au venit și pot primi mesaje', () => faraSeara(async () => {
  await db.exec('delete from runlift.training_asks; update public.members set bot_dm_enabled=true');
  const refuza = async (strica: string, repara: string) => {
    await db.exec(strica);
    expect(await intreaba()).toBeNull();
    expect((await db.query('select from runlift.training_asks')).rows).toHaveLength(0);
    await db.exec(repara);
  };
  await refuza('update public.bot_config set training_feedback=false', 'update public.bot_config set training_feedback=true');
  await refuza('update public.bot_config set enabled=false', 'update public.bot_config set enabled=true');
  await refuza("update public.training_sessions set status='cancelled'", "update public.training_sessions set status='scheduled'");
  await refuza("update public.attendance set response='no'", "update public.attendance set response='yes'");
  await refuza("update public.telegram_group_memberships set state='left'", "update public.telegram_group_memberships set state='in_group'");
  await inceputAcum(110);
  expect(await intreaba()).toBeNull();
  await inceputAcum(245);
  expect(await intreaba()).toBeNull();
  await inceputAcum(130);
  await db.exec(`update public.members set bot_dm_enabled=false where telegram_user_id=${ION}`);
  expect(await peRand()).toEqual([ANA]);
  // Ion n-a deschis botul: întrebarea îl așteaptă în cont, iar mesajul pleacă dacă îl pornește la timp.
  expect((await cheamaIn('admin_training_asks($1)')).trainings[0].asked).toHaveLength(2);
  await db.exec('update public.members set bot_dm_enabled=true');
  expect(await peRand()).toEqual([ION]);
}));

it('automat: doar oamenii aleși, iar lista rămâne când se trece la toți', () => faraSeara(async () => {
  await db.exec('delete from runlift.training_asks; update public.members set bot_dm_enabled=true');
  const [ana, ion] = [await memberId(ANA), await memberId(ION)];
  expect(await automat(true, [ion])).toMatchObject({ auto: true, everyone: false, picked: [ion] });
  expect(await peRand()).toEqual([ION]);
  expect(await automat(true, null)).toMatchObject({ everyone: true, picked: [ion] });
  expect(await peRand()).toEqual([ANA]);
  await db.exec('delete from runlift.training_asks');
  // Lista rămasă goală nu înseamnă „toți”.
  await automat(true, [ana]);
  await db.query('delete from public.members where id=$1', [ana]);
  expect(await intreaba()).toBeNull();
  expect(await automat(false, null)).toMatchObject({ auto: false });
}));

it('de mână: întreabă oamenii bifați la un antrenament recent, chiar cu întrebarea automată oprită', async () => {
  await db.exec('delete from runlift.training_asks; update public.members set bot_dm_enabled=true; update public.bot_config set training_feedback=false');
  await inceputAcum(30);
  const [ana, ion] = [await memberId(ANA), await memberId(ION)];
  const inainte = await cheamaIn('admin_training_asks($1)');
  expect(inainte).toMatchObject({ auto: false, bot_on: true, people: [{ id: ana, name: 'Ana Pop', telegram: true, account: false }, { id: ion }], trainings: [{ id: AZI, asked: [] }] });
  expect(inainte.trainings[0].came.sort()).toEqual([ana, ion].sort());
  expect((await cheamaIn('admin_ask_training($1,$2,$3)', AZI, [ana])).trainings[0].asked).toEqual([ana]);
  await cheamaIn('admin_ask_training($1,$2,$3)', AZI, [ana]);
  expect(await peRand()).toEqual([ANA]);
  // Cine a notat deja din cont nu mai primește mesajul.
  await cheamaIn('admin_ask_training($1,$2,$3)', AZI, [ion]);
  await raspunde(ION, 2);
  expect(await peRand()).toEqual([]);
  await expect(cheamaIn('admin_ask_training($1,$2,$3)', VECHI, [ana])).rejects.toThrow('training_closed');
  // Cine n-a venit nu e întrebat, nici cu id-ul trimis de mână.
  await db.query("delete from runlift.training_asks where member_id=$1", [ion]);
  await db.query("update public.attendance set response='no' where member_id=$1", [ion]);
  expect((await cheamaIn('admin_ask_training($1,$2,$3)', AZI, [ion])).trainings[0].asked).toEqual([ana]);
  for (const [sql, args] of [['admin_training_asks($1)', []], ['admin_training_auto($1,$2,$3)', [true, null]], ['admin_ask_training($1,$2,$3)', [AZI, [ana]]]] as [string, unknown[]][])
    await expect(cheama(sql, [crypto.randomUUID(), ...args])).rejects.toThrow('invalid_token');
});

it('notarea se poate schimba două zile și e doar a celor din grup', async () => {
  expect(await raspunde(ANA, 4)).toBe('saved');
  expect(await raspunde(ANA, 3)).toBe('saved');
  expect(await raspunde(999, 3)).toBe('not_member');
  expect(await raspunde(ANA, 3, VECHI)).toBe('closed');
  await db.exec(`update public.telegram_group_memberships set state='left' where telegram_user_id=${ION}`);
  expect(await raspunde(ION, 1)).toBe('not_member');
  expect(await admin()).toMatchObject([{ id: AZI, came: 2, ratings: [{ name: 'Ana Pop', effort: 3 }], notes: [] }]);
  await inceputAcum(-30);
  expect(await raspunde(ANA, 3)).toBe('closed');
});

it('în admin rămân antrenamentele din ultimele 60 de zile', async () => {
  await db.query(`insert into runlift.training_ratings(session_id,member_id,effort) values($1,$2,2)`, [VECHI, await memberId(ION)]);
  expect(await admin()).toMatchObject([{ id: VECHI, ratings: [{ name: 'Ion Rusu', effort: 2 }] }]);
  await db.exec(`update public.training_sessions set session_date=runlift.sala_azi()-200 where id='${VECHI}'`);
  expect(await admin()).toEqual([]);
  await expect(cheama('admin_training_feedback($1)', [crypto.randomUUID()])).rejects.toThrow('invalid_token');
});

it('în cont: notează ultimul antrenament la care a fost întrebat', async () => {
  const token = await intra();
  expect((await cont(token)).feedback).toMatchObject({ open: { session: AZI, effort: null } });
  expect((await cont(token, 'dash_training', { session: AZI, effort: 2 })).feedback).toMatchObject({ open: { effort: 2 } });
  await expect(cont(token, 'dash_training', { session: VECHI, effort: 2 })).rejects.toThrow('training_closed');
  // Fără întrebare, contul nu arată nimic și nu primește nimic.
  await db.exec('delete from runlift.training_asks');
  expect((await cont(token)).feedback.open).toBeNull();
  await expect(cont(token, 'dash_training', { session: AZI, effort: 2 })).rejects.toThrow('training_closed');
});

it('din cont nu mai notează cine a plecat, a fost scos sau e blocat', async () => {
  const token = await intra();
  const noteaza = () => cont(token, 'dash_training', { session: AZI, effort: 2 });
  for (const stare of ['left', 'kicked']) {
    await db.exec(`update public.telegram_group_memberships set state='${stare}' where telegram_user_id=${ANA}`);
    await expect(noteaza()).rejects.toThrow('group_required');
  }
  await db.exec(`update public.telegram_group_memberships set state='in_group'; update runlift.member_accounts set group_blocked=true`);
  await expect(noteaza()).rejects.toThrow('group_required');
});

it('la unirea a doi membri, notările și întrebările trec la cel păstrat', async () => {
  await raspunde(ANA, 2); await raspunde(ION, 4);
  const [ana, ion] = [await memberId(ANA), await memberId(ION)];
  await db.query('update public.members set telegram_user_id=null where id=$1', [ion]);
  await db.query('update runlift.training_asks set told_at=now() where member_id=$1', [ion]);
  await automat(true, [ion]);
  await cheama('admin_sala_uneste($1,$2,$3)', [ADMIN_TOKEN, ana, ion]);
  expect(await cheamaIn('admin_training_asks($1)')).toMatchObject({ picked: [ana], trainings: [{ asked: [ana] }] });
  // Mesajul primit de cel eliminat nu mai pleacă încă o dată la același om.
  expect((await db.query('select told_at from runlift.training_asks where session_id=$1', [AZI])).rows).toEqual([{ told_at: expect.any(Date) }]);
  const [zi] = await admin();
  expect(zi.ratings).toMatchObject([{ member_id: ana, effort: 2 }]);
});

it('setările botului nu mai schimbă întrebarea automată', async () => {
  const { config } = await cheamaIn('admin_sala_date($1)');
  await cheamaIn('admin_sala_salveaza_config($1,$2)', JSON.stringify({ ...config, training_feedback: false }));
  expect(await cheamaIn('admin_training_asks($1)')).toMatchObject({ auto: true });
});

it('a doua rulare a migrărilor nu schimbă nimic', async () => {
  const corpuri = async () => (await db.query(`select p.oid::regprocedure::text f, md5(p.prosrc) h from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='runlift' order by 1`)).rows;
  await raspunde(ANA, 3);
  const inainte = await corpuri();
  for (const nume of ['dupa-antrenament', 'intreaba-in-privat', 'mesaje'])
    await db.exec(readFileSync(resolve(__dirname, `../../../supabase/sql/supabase-migration-${nume}.sql`), 'utf8'));
  expect(await corpuri()).toEqual(inainte);
  expect((await admin())[0]).toMatchObject({ ratings: [{ effort: 3 }] });
});
