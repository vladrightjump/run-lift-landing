// @vitest-environment node
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { ADMIN_TOKEN, apeluriEdge, caRol, porneste, reseteaza, type BazaTest } from './db';

type Raspuns = { status: string; code?: string; name?: string; token?: string; user_id?: string; bot_username?: string };
type Rand = { user_id: string; group_status: string; schedule_access: boolean; telegram_name: string | null; telegram_username: string | null; telegram_access: boolean; email: string | null };

let db: BazaTest;
beforeAll(async () => { db = await porneste(); }, 60_000);
afterAll(async () => { await db.close(); });

const ANA = 501, ION = 502;
const stare = (telegram: number, state: string) => db.query(
  `insert into public.telegram_group_memberships(telegram_user_id,chat_id,state,observed_at,next_check_at)
   values($1,'-1',$2,now(),now()) on conflict (telegram_user_id) do update set state=excluded.state`, [telegram, state]);
beforeEach(async () => {
  await reseteaza(db);
  await db.exec(`insert into public.bot_config(id,enabled,poll_days,training_time,location) values(1,true,'{0,1,2,3,4,5,6}','23:59','Parc');
    insert into public.members(full_name,telegram_user_id,telegram_username,status) values
      ('Ana Maria Pop',${ANA},'anapop','active'),('Ion',${ION},null,'active');`);
  await stare(ANA, 'in_group');
  await stare(ION, 'in_group');
});

const cere = (telegram: number) => caRol(db, 'service_role', async () =>
  (await db.query<{ r: Raspuns }>('select public.issue_member_entry($1) r', [telegram])).rows[0].r);
const deschide = (code: string | undefined, confirma = false) => caRol(db, 'anon', async () =>
  (await db.query<{ r: Raspuns }>('select runlift.member_entry($1,$2) r', [code, confirma])).rows[0].r);
const intra = async (telegram = ANA) => deschide((await cere(telegram)).code, true);
const cont = (token: string | undefined, actiune = 'read', date = {}) => caRol(db, 'anon', async () =>
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (await db.query<{ r: any }>('select runlift.google_member($1,$2,$3) r', [token, actiune, JSON.stringify(date)])).rows[0].r);
const conturi = (user: string | null = null, actiune = 'list') => caRol(db, 'anon', async () =>
  (await db.query<{ r: Rand[] }>('select runlift.admin_accounts($1,$2,$3) r', [ADMIN_TOKEN, user, actiune])).rows[0].r);
const cuEmail = async (email: string) => caRol(db, 'service_role', async () =>
  (await db.query<{ r: { token: string; user_id: string } }>("select runlift.google_exchange('member',$1,$2,$2) r", [crypto.randomUUID(), email])).rows[0].r);
const numar = async (tabel: string) => (await db.query<{ n: number }>(`select count(*)::int n from runlift.${tabel}`)).rows[0].n;
const antrenament = () => db.exec(`insert into public.training_sessions(session_date,starts_at)
  values((now() at time zone 'Europe/Chisinau')::date+1,'19:00')`);

// ── Linkul de intrare ───────────────────────────────────────────────────────

it('prima intrare confirmată creează un singur cont, legat și cu numele din grup', async () => {
  const { code } = await cere(ANA);
  // Previzualizările nu consumă linkul.
  for (let i = 0; i < 3; i++) expect(await deschide(code)).toEqual({ status: 'confirm', name: 'Ana Maria Pop' });
  expect(await numar('member_accounts')).toBe(0);
  const sesiune = await deschide(code, true);
  expect(sesiune.status).toBe('open');
  expect(await cont(sesiune.token)).toMatchObject({ user_id: sesiune.user_id, first_name: 'Ana', last_name: 'Maria Pop', email: null, online: false });
  expect(await cont(sesiune.token, 'dashboard')).toMatchObject({ linked: true, telegram_name: 'Ana Maria Pop', messages: false });

  // Revenirea deschide același cont; un nume dintr-un cuvânt nu inventează familia.
  expect((await intra()).user_id).toBe(sesiune.user_id);
  expect(await cont((await intra(ION)).token)).toMatchObject({ first_name: 'Ion', last_name: '' });
  expect(await numar('member_accounts')).toBe(2);
});

it('un link folosit, expirat sau înlocuit nu mai intră în niciun cont', async () => {
  const { code } = await cere(ANA);
  expect((await deschide(code, true)).status).toBe('open');
  expect((await deschide(code, true)).status).toBe('expired');
  const vechi = await cere(ANA), nou = await cere(ANA);
  expect((await deschide(vechi.code, true)).status).toBe('expired');
  await db.exec("update runlift.member_entry_codes set expires_at=now()-interval '1 second'");
  expect((await deschide(nou.code)).status).toBe('expired');
  expect((await deschide(nou.code, true)).status).toBe('expired');
  expect((await deschide('altceva', true)).status).toBe('expired');
  expect(await numar('google_member_sessions')).toBe(1);
  await cere(ANA);
  const { rows } = await db.query<{ minute: number }>('select round(extract(epoch from expires_at-now())/60)::int as minute from runlift.member_entry_codes');
  expect(rows).toEqual([{ minute: 10 }]);
});

it('doar cine e în grup primește un cont nou; un cont deja legat rămâne accesibil', async () => {
  const { user_id } = await intra(ANA);
  await stare(ANA, 'left');
  await stare(ION, 'left');
  expect((await intra(ANA)).user_id).toBe(user_id);
  expect(await cere(ION)).toEqual({ status: 'not_member' });
  expect(await cere(999)).toEqual({ status: 'not_member' });
  // A plecat între cerere și confirmare.
  await stare(ION, 'in_group');
  const { code } = await cere(ION);
  await stare(ION, 'kicked');
  expect((await deschide(code, true)).status).toBe('not_member');
  expect(await numar('member_accounts')).toBe(1);
});

it('codurile și cererea lor nu sunt la îndemâna browserului, iar sesiunea nu deschide panoul', async () => {
  const { code } = await cere(ANA);
  expect((await db.query<{ code_hash: string }>('select code_hash from runlift.member_entry_codes')).rows[0].code_hash).not.toContain(code);
  for (const rol of ['anon', 'authenticated']) {
    await expect(caRol(db, rol, () => db.query('select public.issue_member_entry(501)'))).rejects.toThrow('permission denied');
    for (const tabel of ['member_entry_codes', 'member_access_notices']) {
      await expect(caRol(db, rol, () => db.query(`select * from runlift.${tabel}`))).rejects.toThrow('permission denied');
    }
  }
  const { token, user_id } = await deschide(code, true);
  await db.query("insert into runlift.admin_users(username,password_hash,member_id) values('delegat','x',$1)", [user_id]);
  expect((await db.query<{ ok: boolean }>('select runlift.admin_check_token($1) ok', [token])).rows[0].ok).not.toBe(true);
});

// ── Accesul la grup ─────────────────────────────────────────────────────────

it('grupul din Telegram dă acces cât timp omul e în el', async () => {
  await antrenament();
  const { token } = await intra();
  expect(await cont(token)).toMatchObject({ group_status: 'approved', schedule_access: true, online: false });
  expect((await cont(token)).schedule).toHaveLength(1);
  const [zi] = (await cont(token, 'dashboard')).upcoming;
  expect((await cont(token, 'dash_answer', { date: zi.date, response: 'yes' })).upcoming[0]).toMatchObject({ mine: 'yes', coming: ['Ana'] });

  await db.exec("insert into public.training_sessions(session_date,starts_at) values('2026-01-05','19:00')");
  for (const plecat of ['left', 'kicked']) {
    await stare(ANA, plecat);
    expect((await cont(token)).schedule).toEqual([]);
    const panou = await cont(token, 'dashboard');
    expect(panou).toMatchObject({ upcoming: [], left_group: true });
    expect(panou.trainings).toHaveLength(1);
    await expect(cont(token, 'dash_answer', { date: zi.date, response: 'no' })).rejects.toThrow('group_required');
  }
});

it('decizia organizatorului ține chiar dacă omul e în grup, până la aprobare', async () => {
  const { token, user_id } = await intra();
  expect(await conturi()).toEqual([expect.objectContaining({ user_id, group_status: 'approved', telegram_access: true,
    telegram_name: 'Ana Maria Pop', telegram_username: 'anapop', email: null })]);
  await conturi(user_id!, 'revoke');
  expect(await cont((await intra()).token)).toMatchObject({ group_status: 'none', schedule_access: false });
  expect((await conturi())[0]).toMatchObject({ group_status: 'none', telegram_access: false });
  // O cerere nouă așteaptă decizia, iar respingerea lasă accesul oprit.
  const date = { first_name: 'Ana', last_name: 'Pop' };
  expect(await cont(token, 'apply', date)).toMatchObject({ group_status: 'pending', schedule_access: false });
  await conturi(user_id!, 'decline');
  expect(await cont(token)).toMatchObject({ group_status: 'declined', schedule_access: false });
  await conturi(user_id!, 'approve');
  expect(await cont(token)).toMatchObject({ group_status: 'approved', schedule_access: true });
});

it('un cont cu email, nelegat, păstrează regulile de până acum', async () => {
  const { token, user_id } = await cuEmail('ana@example.com');
  expect(await cont(token)).toMatchObject({ group_status: 'none', schedule_access: false });
  await conturi(user_id, 'approve');
  expect(await cont(token)).toMatchObject({ group_status: 'approved', schedule_access: true });
  expect((await conturi())[0]).toMatchObject({ telegram_access: false, telegram_name: null });
});

it('răspunsurile date înainte de sondaj se mută doar pentru cine are acces', async () => {
  const ana = await intra(ANA), ion = await intra(ION);
  const [zi] = (await cont(ana.token, 'dashboard')).upcoming;
  await cont(ana.token, 'dash_answer', { date: zi.date, response: 'yes' });
  await cont(ion.token, 'dash_answer', { date: zi.date, response: 'yes' });
  await conturi(ion.user_id!, 'revoke');
  expect((await cont(ana.token, 'dashboard')).upcoming[0].coming).toEqual(['Ana']);
  await db.query("insert into public.training_sessions(session_date,starts_at) values($1,'23:59')", [zi.date]);
  expect((await db.query('select m.full_name from public.attendance a join public.members m on m.id=a.member_id')).rows).toEqual([{ full_name: 'Ana Maria Pop' }]);
});

it('Telegramul nu se deconectează cât timp e singura cale de intrare', async () => {
  const { token, user_id } = await intra();
  await expect(cont(token, 'dash_unlink')).rejects.toThrow('email_required');
  expect((await cont(token, 'dashboard')).linked).toBe(true);
  await db.query("update runlift.member_accounts set member_email='ana@example.com' where user_id=$1", [user_id]);
  expect(await cont(token, 'dash_unlink')).toMatchObject({ linked: false, upcoming: [] });
});

it('deconectarea nu ocolește accesul retras de organizator', async () => {
  const { token, user_id } = await intra();
  await db.query("update runlift.member_accounts set member_email='ana@example.com' where user_id=$1", [user_id]);
  await conturi(user_id!, 'revoke');
  await expect(cont(token, 'dash_unlink')).rejects.toThrow('group_blocked');
  const din_nou = await intra();
  expect(din_nou.user_id).toBe(user_id);
  expect(await cont(din_nou.token)).toMatchObject({ schedule_access: false });
  await conturi(user_id!, 'approve');
  expect(await cont(token, 'dash_unlink')).toMatchObject({ linked: false });
});

it('unirea a doi membri nu lasă un cont fără nicio intrare', async () => {
  const ana = await intra(ANA);
  const id = async (t: number) => (await db.query<{ id: string }>('select id from public.members where telegram_user_id=$1', [t])).rows[0].id;
  const [a, i] = [await id(ANA), await id(ION)];
  const ion = await intra(ION);
  await expect(db.query('select public.merge_members($1,$2)', [a, i])).rejects.toThrow('fără email');
  await db.query("update runlift.member_accounts set member_email='ion@example.com' where user_id=$1", [ion.user_id]);
  await db.query('select public.merge_members($1,$2)', [a, i]);
  expect((await cont(ana.token, 'dashboard')).linked).toBe(true);
});

it('migrarea recunoaște retragerile vechi din jurnal și se poate repeta', async () => {
  const retras = await cuEmail('retras@example.com'), revenit = await cuEmail('revenit@example.com');
  for (const [user, actiune, ore] of [[retras.user_id, 'approve', 3], [retras.user_id, 'revoke', 2], [retras.user_id, 'disable', 1],
    [revenit.user_id, 'revoke', 3], [revenit.user_id, 'approve', 2]]) {
    await db.query(`insert into runlift.admin_events(tip,detaliu,created_at) values('member_access',$1,now()-make_interval(hours=>$2))`,
      [JSON.stringify({ user_id: user, action: actiune }), ore]);
  }
  const sql = readFileSync(resolve(__dirname, '../../../supabase/sql/supabase-migration-intrare-telegram.sql'), 'utf8');
  for (let i = 0; i < 2; i++) {
    await db.exec(sql);
    expect((await db.query('select member_email, group_blocked, online_blocked from runlift.member_accounts order by member_email')).rows).toEqual([
      { member_email: 'retras@example.com', group_blocked: true, online_blocked: true },
      { member_email: 'revenit@example.com', group_blocked: false, online_blocked: false },
    ]);
  }
});

// ── Vestea despre decizii ───────────────────────────────────────────────────

const urmatoarea = () => caRol(db, 'service_role', async () =>
  (await db.query<{ r: { id: string; recipient: string; action: string } | null }>('select runlift.claim_access_notice() r')).rows[0].r);

it('fără email, fiecare decizie ajunge o singură dată la bot; cu email, rămâne emailul', async () => {
  const { user_id } = await intra();
  for (const actiune of ['revoke', 'approve', 'enable', 'disable', 'disable_events', 'enable_events']) await conturi(user_id!, actiune);
  await db.query("update runlift.member_accounts set group_status='pending', online_request='pending' where user_id=$1", [user_id]);
  await conturi(user_id!, 'decline');
  await conturi(user_id!, 'decline_online');
  const primite: { id: string; recipient: string; action: string }[] = [];
  for (let n = await urmatoarea(); n; n = await urmatoarea()) primite.push(n);
  expect(primite.map((n) => n.action)).toEqual(['revoke', 'approve', 'enable', 'disable', 'disable_events', 'enable_events', 'decline', 'decline_online']);
  expect(new Set(primite.map((n) => n.recipient))).toEqual(new Set([String(ANA)]));
  await caRol(db, 'service_role', () => db.query('select runlift.finish_access_notice($1,false)', [primite[0].id]));
  expect((await db.query('select outcome from runlift.member_access_notices order by id limit 2')).rows).toEqual([{ outcome: 'failed' }, { outcome: null }]);
  expect(await apeluriEdge(db)).toEqual([]);

  const altul = await cuEmail('ana@example.com');
  await conturi(altul.user_id, 'approve');
  expect(await apeluriEdge(db)).toHaveLength(1);
  expect(await urmatoarea()).toBeNull();
});
