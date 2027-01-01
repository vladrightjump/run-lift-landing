// @vitest-environment node
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { ADMIN_TOKEN, caRol, porneste, reseteaza, type BazaTest } from './db';

let db: BazaTest;
beforeAll(async () => { db = await porneste(); }, 60_000);
afterAll(async () => { await db.close(); });

const ANA = 501, ION = 502, EMAIL = 'ana@example.com';
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const cheama = (rol: string, sql: string, args: unknown[] = []) => caRol(db, rol, async () => (await db.query<{ r: any }>(`select runlift.${sql} r`, args)).rows[0].r);
const bot = (sql: string, args: unknown[] = []) => cheama('service_role', sql, args);
const revendica = () => bot("claim_event_post('-1')");
const raspunde = (telegram: number, raspuns: string, editie = 7) => bot('event_group_answer($1,$2,$3,$4)', [editie, telegram, 'Nume', raspuns]);
const intra = async (telegram = ANA) => {
  const { code } = await caRol(db, 'service_role', async () => (await db.query<{ r: { code: string } }>('select public.issue_member_entry($1) r', [telegram])).rows[0].r);
  return cheama('anon', 'member_entry($1,true)', [code]) as Promise<{ token: string; user_id: string }>;
};
const cont = (token: string, actiune = 'read', date: object = {}) => cheama('anon', 'google_member($1,$2,$3)', [token, actiune, JSON.stringify(date)]);
const inscrie = (tabel = 'registrations', email = EMAIL) =>
  db.query(`insert into runlift.${tabel}(nume,telefon,email,acord) values('Ana Pop','069000001',$1,true)`, [email]);
const leaga = (token: string, email = EMAIL) => bot('link_event_signup($1,$2)', [token, email]);

beforeEach(async () => {
  await reseteaza(db);
  await db.exec(`insert into public.members(full_name,telegram_user_id,status) values('Ana Pop',${ANA},'active'),('Ion Rusu',${ION},'active');
    insert into public.telegram_group_memberships(telegram_user_id,chat_id,state,observed_at,next_check_at)
      values(${ANA},'-1','in_group',now(),now()),(${ION},'-1','in_group',now(),now());`);
});

// ── Mesajul din grup ────────────────────────────────────────────────────────

it('ediția deschisă se rezervă o singură dată', async () => {
  expect(await revendica()).toMatchObject({ edition: 7, open: true, taken: 0, waitlist_open: true, going: [], attempts: 1 });
  expect(await revendica()).toBeNull();
  await bot("finish_event_post(7,'sent',44)");
  expect(await revendica()).toBeNull();
  expect(await bot('event_group_state()')).toMatchObject({ chat_id: '-1', message_id: 44 });
});

it('o postare refuzată se reia după 15 minute, una neconfirmată niciodată', async () => {
  const vechi = () => db.exec("update runlift.event_group_posts set claimed_at=now()-interval '16 minutes'");
  await revendica();
  await bot("finish_event_post(7,'failed',null)");
  expect(await revendica()).toBeNull();
  await vechi();
  expect(await revendica()).toMatchObject({ attempts: 2 });
  await bot("finish_event_post(7,'unconfirmed',null)");
  await vechi();
  expect(await revendica()).toBeNull();
});

it('nimic de postat cu înscrierile închise sau fără ediție publicată', async () => {
  await reseteaza(db, { deadline: '2020-01-01T00:00:00Z' });
  expect(await revendica()).toBeNull();
  expect(await bot('event_group_state()')).toMatchObject({ open: false });
  await db.exec("update runlift.event_config set status='superseded'");
  expect(await revendica()).toBeNull();
  expect(await bot('event_group_state()')).toBeNull();
});

it('răspunsurile se pot schimba, iar cine pleacă din grup dispare din listă', async () => {
  expect(await raspunde(ANA, 'yes')).toEqual({ status: 'saved', registered: false });
  await raspunde(ION, 'yes');
  await raspunde(999, 'yes');
  const vin = async () => (await bot('event_group_state()')).going;
  expect(await vin()).toEqual(['Ana', 'Ion', 'Nume']);
  await raspunde(ION, 'no');
  await db.exec(`update public.telegram_group_memberships set state='left' where telegram_user_id=${ANA}`);
  expect(await vin()).toEqual(['Nume']);
  expect(await raspunde(ANA, 'yes', 6)).toEqual({ status: 'closed' });
});

// ── Înscrierea legată de cont ───────────────────────────────────────────────

it('înscrierea făcută din contul fără email apare în cont, în admin și la bot', async () => {
  const { token, user_id } = await intra();
  await inscrie();
  expect((await cont(token)).events).toEqual([]);
  expect(await leaga(token, ' Ana@Example.com ')).toBe(true);
  expect(await leaga(token)).toBe(true);
  expect(await cont(token)).toMatchObject({ email: null, events: [{ edition: 7, status: 'registered', current: true }] });
  const conturi = await cheama('anon', 'admin_accounts($1)', [ADMIN_TOKEN]) as { user_id: string; events: object[] }[];
  expect(conturi.find((c) => c.user_id === user_id)!.events).toHaveLength(1);
  expect(await raspunde(ANA, 'yes')).toEqual({ status: 'saved', registered: true });
  await db.exec('update runlift.registrations set renuntat_la=now()');
  expect(await raspunde(ANA, 'yes')).toMatchObject({ registered: false });
});

it('lista de așteptare se leagă la fel și rămâne legată după promovare', async () => {
  const { token } = await intra();
  await inscrie('event_waitlist');
  await leaga(token);
  expect((await cont(token)).events).toMatchObject([{ status: 'waiting' }]);
  await db.exec('delete from runlift.event_waitlist');
  await inscrie();
  expect((await cont(token)).events).toMatchObject([{ status: 'registered' }]);
});

it('nu leagă fără sesiune, fără înscriere sau o înscriere mai veche', async () => {
  const { token } = await intra();
  expect(await leaga(token)).toBe(false);
  await inscrie();
  expect(await leaga(crypto.randomUUID())).toBe(false);
  await db.exec("update runlift.registrations set created_at=now()-interval '1 hour'");
  expect(await leaga(token)).toBe(false);
  expect((await db.query('select 1 from runlift.member_event_signups')).rows).toHaveLength(0);
});

it('cine are deja un loc poate înscrie pe altcineva fără să apară la el', async () => {
  const { token } = await intra();
  await inscrie();
  await leaga(token);
  await inscrie('registrations', 'prieten@example.com');
  expect(await leaga(token, 'prieten@example.com')).toBe(false);
  expect((await cont(token)).events).toHaveLength(1);
  await db.exec('update runlift.registrations set renuntat_la=now()');
  expect(await leaga(token, 'prieten@example.com')).toBe(true);
});

it('adresa din formular nu deschide și nu schimbă niciun cont', async () => {
  const { token } = await intra();
  const strain = (await caRol(db, 'service_role', async () => (await db.query<{ r: { token: string } }>(
    "select runlift.google_exchange('member',$1,'g','ion@example.com') r", [crypto.randomUUID()])).rows[0].r)).token;
  await inscrie('registrations', 'ion@example.com');
  await leaga(token, 'ion@example.com');
  expect((await cont(token)).email).toBeNull();
  expect((await cont(strain)).events).toHaveLength(1);
});

it('la unirea conturilor, înscrierile trec la cel care rămâne', async () => {
  const { token } = await intra();
  await inscrie('registrations', 'alta@example.com');
  await leaga(token, 'alta@example.com');
  await caRol(db, 'service_role', () => db.query("select runlift.google_exchange('member',$1,'g',$2)", [crypto.randomUUID(), EMAIL]));
  const email = (a: string) => bot("member_email_exchange($1,$2,$3,'dovada')", [a, token, EMAIL]);
  await email('attach');
  const unit = await email('attach_combine');
  expect(unit.status).toBe('combined');
  expect((await cont(unit.token)).events).toMatchObject([{ edition: 7, status: 'registered' }]);
});

// ── Profilul ────────────────────────────────────────────────────────────────

it('contul nou preia obiectivul spus botului, dar nu îl rescrie mai târziu', async () => {
  await db.exec(`insert into public.telegram_member_profiles(telegram_user_id,display_name,full_name,training_goal) values(${ANA},'Ana Pop','Ana Pop','Primul HYROX')`);
  const { token } = await intra();
  expect((await cont(token)).goal).toBe('Primul HYROX');
  await cont(token, 'profile', { first_name: 'Ana', last_name: 'Pop', goal: 'Altul' });
  expect((await cont((await intra()).token)).goal).toBe('Altul');
  expect((await cont((await intra(ION)).token)).goal).toBe('');
});

it('feedbackul se salvează o singură dată și fără nicio legătură cu omul', async () => {
  const { token, user_id } = await intra();
  // Un id cu 501 în el, adică ID-ul de Telegram al Anei: coloana `id` e a cererii, nu spune cine e omul.
  const feedback = { id: '00000000-0501-4000-8000-000000000501', feeling: 1, topics: ['run', 'social'], comment: '  ' };
  expect(await cont(token, 'dash_feedback', feedback)).toMatchObject({ user_id, linked: true });
  await cont(token, 'dash_feedback', feedback);
  const { rows } = await db.query<Record<string, unknown>>('select * from public.telegram_feedback');
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({ id: feedback.id, feeling: 1, topics: ['run', 'social'], comment: null });
  expect(JSON.stringify({ ...rows[0], id: undefined })).not.toMatch(new RegExp(`${user_id}|${ANA}`));
  await expect(cont(token, 'dash_feedback', { ...feedback, id: crypto.randomUUID(), topics: [] })).rejects.toThrow();
  await db.exec(`update public.telegram_group_memberships set state='left' where telegram_user_id=${ANA}`);
  await expect(cont(token, 'dash_feedback', { ...feedback, id: crypto.randomUUID() })).rejects.toThrow('group_required');
});

it('a doua rulare a migrării nu schimbă nimic', async () => {
  const corpuri = async () => (await db.query(`select p.proname, md5(p.prosrc) h from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='runlift' order by 1,2`)).rows;
  const inainte = await corpuri();
  // Migrarea obiectivelor scoate din `member_entry` un rând pus de aceasta, deci se rulează în ordine.
  for (const nume of ['eveniment-in-grup', 'obiective-raspunsuri']) {
    await db.exec(readFileSync(resolve(__dirname, `../../../supabase/sql/supabase-migration-${nume}.sql`), 'utf8'));
  }
  expect(await corpuri()).toEqual(inainte);
});
