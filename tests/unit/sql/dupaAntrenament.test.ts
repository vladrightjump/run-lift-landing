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
const raspunde = async (om: number, efort: number | null, nota: string | null = null, sesiune = AZI) =>
  (await bot('telegram_training_answer($1,$2,$3,$4)', [om, sesiune, efort, nota])).status;
const mesaj = () => bot('claim_note_message()');
const admin = () => cheama('admin_training_feedback($1)', [ADMIN_TOKEN]);
const raspunsAdmin = (id: string, vazut: string | null, text: string | null) => cheama('admin_note_reply($1,$2,$3,$4)', [ADMIN_TOKEN, id, vazut, text]);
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
  await db.exec(`insert into public.bot_config(id,training_feedback) values(1,true);
    insert into public.members(full_name,telegram_user_id) values('Ana Pop',${ANA}),('Ion Rusu',${ION});
    insert into public.telegram_group_memberships(telegram_user_id,chat_id,state,observed_at,next_check_at)
      values(${ANA},'-1','in_group',now(),now()),(${ION},'-1','in_group',now(),now());
    insert into public.training_sessions(id,session_date,starts_at,location) values
      ('${AZI}',runlift.sala_azi(),'06:10','Parc'),('${VECHI}',runlift.sala_azi()-30,'06:10','Parc');
    insert into public.attendance(session_id,member_id,response) select s.id,m.id,'yes' from public.training_sessions s, public.members m;`);
  await inceputAcum(130);
});

const laOra = async (ora: string) => (await db.query<{ due: string }>(
  `select to_char(runlift.training_question_due('2026-10-06',$1) at time zone 'Europe/Chisinau','DD HH24:MI') due`, [ora])).rows[0].due;

it('întrebarea vine la două ore de la start, iar seara târziu așteaptă dimineața', async () => {
  expect(await Promise.all(['06:10', '19:00', '19:30', '22:30'].map(laOra))).toEqual(['06 08:10', '06 21:00', '07 08:30', '07 08:30']);
});

it('întrebarea pleacă o singură dată, numai cu comutatorul pornit și numai dacă a venit cineva', async () => {
  // Fără regula de seară, ca testul să nu depindă de ora la care rulează.
  const regula = (await db.query<{ f: string }>(`select pg_get_functiondef('runlift.training_question_due(date,time)'::regprocedure) f`)).rows[0].f;
  await db.exec(`create or replace function runlift.training_question_due(p_date date, p_time time) returns timestamptz language sql stable set search_path to ''
    as $$ select runlift.training_start(p_date,p_time)+interval '2 hours' $$`);
  try {
    const refuza = async (strica: string, repara: string) => {
      await db.exec(strica);
      expect(await bot('claim_training_question()')).toBeNull();
      await db.exec(repara);
    };
    await refuza('update public.bot_config set training_feedback=false', 'update public.bot_config set training_feedback=true');
    await refuza('update public.bot_config set enabled=false', 'update public.bot_config set enabled=true');
    await refuza("update public.training_sessions set status='cancelled'", "update public.training_sessions set status='scheduled'");
    await refuza("update public.attendance set response='no'", "update public.attendance set response='yes'");
    await inceputAcum(110);
    expect(await bot('claim_training_question()')).toBeNull();
    await inceputAcum(245);
    expect(await bot('claim_training_question()')).toBeNull();
    await inceputAcum(130);
    expect(await bot('claim_training_question()')).toMatchObject({ session: AZI });
    expect(await bot('claim_training_question()')).toBeNull();
  } finally { await db.exec(regula); }
});

it('notarea se poate schimba două zile și e doar a celor din grup', async () => {
  expect(await raspunde(ANA, 4)).toBe('saved');
  expect(await raspunde(ANA, 3)).toBe('saved');
  expect(await raspunde(999, 3)).toBe('not_member');
  expect(await raspunde(ANA, 3, null, VECHI)).toBe('closed');
  await db.exec(`update public.telegram_group_memberships set state='left' where telegram_user_id=${ION}`);
  expect(await raspunde(ION, 1)).toBe('not_member');
  expect(await admin()).toMatchObject([{ id: AZI, came: 2, ratings: [{ name: 'Ana Pop', effort: 3 }], notes: [] }]);
  await inceputAcum(-30);
  expect(await raspunde(ANA, 3)).toBe('closed');
});

it('nota ajunge o dată la organizatori, iar răspunsul o dată la membru', async () => {
  await raspunde(ANA, 3);
  expect(await raspunde(ANA, null, '  Mă doare genunchiul ')).toBe('saved');
  expect(await raspunde(ANA, null, 'Mă doare genunchiul')).toBe('saved');
  const nota = await mesaj();
  expect(nota).toMatchObject({ kind: 'note', name: 'Ana Pop', effort: 3, text: 'Mă doare genunchiul' });
  expect(await mesaj()).toBeNull();
  expect(await bot('telegram_note_reply($1,$2,$3)', [nota.id, 'Vlad', null])).toMatchObject({ status: 'open', name: 'Ana Pop' });
  expect(await bot('telegram_note_reply($1,$2,$3)', [nota.id, 'Vlad', 'Mergi mai ușor marți'])).toMatchObject({ status: 'saved' });
  expect(await bot('telegram_note_reply($1,$2,$3)', [nota.id, 'Roma', 'Altceva'])).toMatchObject({ status: 'answered', reply_by: 'Vlad' });
  // Același răspuns, livrat de Telegram încă o dată.
  expect(await bot('telegram_note_reply($1,$2,$3)', [nota.id, 'Vlad', 'Mergi mai ușor marți'])).toMatchObject({ status: 'saved' });
  expect(await mesaj()).toMatchObject({ kind: 'reply', recipient: String(ANA), reply: 'Mergi mai ușor marți', reply_by: 'Vlad' });
  expect(await mesaj()).toBeNull();
  // Corectura din admin nu mai trimite un mesaj și nu trece peste textul altcuiva.
  await expect(raspunsAdmin(nota.id, null, 'Pe nevăzute')).rejects.toThrow('note_changed');
  expect((await raspunsAdmin(nota.id, 'Mergi mai ușor marți', 'Marți mergi ușor'))[0].notes[0]).toMatchObject({ reply: 'Marți mergi ușor', reply_by: 'Operator' });
  await raspunsAdmin(nota.id, 'Mergi mai ușor marți', 'Marți mergi ușor');
  expect(await mesaj()).toBeNull();
});

it('cel mult cinci note la un antrenament', async () => {
  for (const n of [1, 2, 3, 4, 5]) expect(await raspunde(ANA, null, `nota ${n}`)).toBe('saved');
  expect(await raspunde(ANA, null, 'nota 6')).toBe('too_many');
  expect(await raspunde(ANA, null, 'nota 5')).toBe('saved');
});

it('în admin rămân antrenamentele recente și notele vechi fără răspuns', async () => {
  await db.exec(`update public.training_sessions set session_date=runlift.sala_azi()-200 where id='${VECHI}'`);
  await db.query(`insert into runlift.training_ratings(session_id,member_id,effort) values($1,$2,2)`, [VECHI, await memberId(ION)]);
  expect(await admin()).toEqual([]);
  const { id } = (await db.query<{ id: string }>(`insert into runlift.training_notes(session_id,member_id,text) values($1,$2,'Veche') returning id`, [VECHI, await memberId(ION)])).rows[0];
  expect(await admin()).toMatchObject([{ id: VECHI, notes: [{ text: 'Veche' }] }]);
  expect(await raspunsAdmin(id, null, 'Gata')).toEqual([]);
  await expect(cheama('admin_training_feedback($1)', [crypto.randomUUID()])).rejects.toThrow('invalid_token');
  await expect(cheama('admin_note_reply($1,$2,$3,$4)', [crypto.randomUUID(), id, 'Gata', 'x'])).rejects.toThrow('invalid_token');
});

it('în cont: notează ultimul antrenament, scrie o notă și vede răspunsul', async () => {
  const token = await intra();
  expect((await cont(token)).feedback).toMatchObject({ open: { session: AZI, effort: null }, notes: [] });
  const dupa = await cont(token, 'dash_training', { session: AZI, effort: 2, note: 'A fost bine' });
  expect(dupa.feedback).toMatchObject({ open: { effort: 2 }, notes: [{ text: 'A fost bine', reply: null }] });
  await raspunsAdmin(dupa.feedback.notes[0].id, null, 'Bravo');
  expect((await cont(token)).feedback.notes).toMatchObject([{ reply: 'Bravo', reply_by: 'Operator' }]);
  await expect(cont(token, 'dash_training', { session: VECHI, effort: 2 })).rejects.toThrow('training_closed');
  for (const inchide of ["update public.bot_config set training_feedback=false", "update public.bot_config set training_feedback=true; update public.attendance set response='no'"]) {
    await db.exec(inchide);
    expect((await cont(token)).feedback.open).toBeNull();
  }
});

it('din cont nu mai scrie cine a plecat, a fost scos sau e blocat, iar a șasea notă e refuzată cu motivul ei', async () => {
  const token = await intra();
  const scrie = (note: string) => cont(token, 'dash_training', { session: AZI, note });
  for (const n of [1, 2, 3, 4, 5]) await scrie(`nota ${n}`);
  await expect(scrie('nota 6')).rejects.toThrow('training_too_many');
  await db.exec('delete from runlift.training_notes');
  for (const stare of ['left', 'kicked']) {
    await db.exec(`update public.telegram_group_memberships set state='${stare}' where telegram_user_id=${ANA}`);
    await expect(scrie('după plecare')).rejects.toThrow('group_required');
  }
  await db.exec(`update public.telegram_group_memberships set state='in_group'; update runlift.member_accounts set group_blocked=true`);
  await expect(scrie('blocat')).rejects.toThrow('group_required');
  expect(await mesaj()).toBeNull();
});

it('la unirea a doi membri, notările și notele trec la cel păstrat', async () => {
  await raspunde(ANA, 2); await raspunde(ION, 4);
  await raspunde(ANA, null, 'la fel'); await raspunde(ION, null, 'la fel'); await raspunde(ION, null, 'doar Ion');
  const [ana, ion] = [await memberId(ANA), await memberId(ION)];
  await db.query(`update runlift.training_notes set reply='Răspuns', reply_by='Vlad', replied_at=now() where text='la fel' and member_id=$1`, [ion]);
  await db.query('update public.members set telegram_user_id=null where id=$1', [ion]);
  await cheama('admin_sala_uneste($1,$2,$3)', [ADMIN_TOKEN, ana, ion]);
  const [zi] = await admin();
  expect(zi.ratings).toMatchObject([{ member_id: ana, effort: 2 }]);
  expect(zi.notes.map((n: { text: string; name: string }) => [n.name, n.text])).toEqual([['Ana Pop', 'doar Ion'], ['Ana Pop', 'la fel']]);
  expect(zi.notes[1].reply).toBe('Răspuns');
});

it('comutatorul se salvează, iar un admin deschis dinainte nu îl oprește', async () => {
  const config = (await cheama('admin_sala_date($1)', [ADMIN_TOKEN])).config;
  const pornit = async () => (await db.query<{ p: boolean }>('select training_feedback p from public.bot_config')).rows[0].p;
  const salveaza = (c: object) => cheama('admin_sala_salveaza_config($1,$2)', [ADMIN_TOKEN, JSON.stringify(c)]);
  expect(config.training_feedback).toBe(true);
  await salveaza({ ...config, training_feedback: false });
  expect(await pornit()).toBe(false);
  await db.exec('update public.bot_config set training_feedback=true');
  const { training_feedback: _, ...vechi } = config;
  await salveaza(vechi);
  expect(await pornit()).toBe(true);
});

it('a doua rulare a migrării nu schimbă nimic', async () => {
  const corpuri = async () => (await db.query(`select p.oid::regprocedure::text f, md5(p.prosrc) h from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='runlift' order by 1`)).rows;
  await raspunde(ANA, 3, 'rămâne');
  const inainte = await corpuri();
  await db.exec(readFileSync(resolve(__dirname, '../../../supabase/sql/supabase-migration-dupa-antrenament.sql'), 'utf8'));
  expect(await corpuri()).toEqual(inainte);
  expect((await admin())[0]).toMatchObject({ ratings: [{ effort: 3 }], notes: [{ text: 'rămâne' }] });
});
