import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';

/**
 * Schema `runlift` din producție, încărcată într-un Postgres care rulează în
 * proces (PGlite). Fixture-ul e `supabase/schema/runlift.sql` — un instantaneu
 * GENERAT din baza reală, nu o rescriere: funcțiile, triggerele, drepturile și
 * politicile testate aici sunt exact cele care rulează live.
 *
 * Ce nu poate veni din instantaneu, fiindcă ține de infrastructura Supabase:
 *  • rolurile `anon` / `authenticated` / `service_role` (ultimul cu `bypassrls`);
 *  • `pgcrypto` în schema `extensions` (`admin_login` cheamă `crypt`);
 *  • `net.http_post` (pg_net), prin care triggerele cheamă funcțiile Edge. Aici
 *    e un dublu care ÎNREGISTREAZĂ apelurile, deci testele pot verifica faptul
 *    că s-a cerut un email — fără să trimită vreunul.
 */

const SCHEMA_SQL = readFileSync(
  resolve(__dirname, '../../../supabase/schema/runlift.sql'),
  'utf8'
);

/**
 * Tabelele grupului de antrenament din `public` (fostul gym-app + botul de
 * Telegram), tot ca instantaneu generat din producție. Se încarcă după
 * `runlift.sql`: funcțiile `runlift.admin_sala_*` citesc din ele.
 */
const SALA_SQL = readFileSync(resolve(__dirname, '../../../supabase/schema/sala.sql'), 'utf8');

/**
 * Migrări scrise, dar încă neaplicate live, deci absente din instantanee. Se
 * încarcă peste ele, ca testele să ruleze schema de după migrare. Fiecare migrare
 * de aici se poate rula de mai multe ori. După `apply_migration` și regenerarea
 * instantaneelor, scoate-o din listă: instantaneul o conține deja.
 *
 * `supabase-migration-gym-staff.sql` nu e aici: păstrează drepturile gym-app, iar
 * suita rulează cu tabelele închise de tot. Are testul ei, `gymStaff.test.ts`.
 */
const MIGRARI_NEAPLICATE = [
  // Gym-app e abandonat, deci Run + Lift închide singur accesul lui la `members`
  // și `payments`. Merge înaintea lui member-activation, care se oprește cât timp
  // `anon` sau `authenticated` mai au drepturi pe cele două tabele.
  '../../../supabase/sql/supabase-migration-gym-app-acces-inchis.sql',
  '../../../supabase/sql/supabase-migration-member-activation.sql',
  '../../../supabase/sql/supabase-migration-access-paths.sql',
  '../../../supabase/sql/supabase-migration-adresa-unica.sql',
  '../../../supabase/sql/supabase-migration-bot-anunturi.sql',
  '../../../supabase/sql/supabase-migration-profil-dashboard.sql',
  '../../../supabase/sql/supabase-migration-intrare-telegram.sql',
  '../../../supabase/sql/supabase-migration-eveniment-in-grup.sql',
  '../../../supabase/sql/supabase-migration-obiective-raspunsuri.sql',
  '../../../supabase/sql/supabase-migration-ceas.sql',
  '../../../supabase/sql/supabase-migration-ceas-cheie.sql',
  '../../../supabase/sql/supabase-migration-ceas-performanta.sql',
  '../../../supabase/sql/supabase-migration-ceas-marci.sql',
  '../../../supabase/sql/supabase-migration-ceas-acces.sql',
  '../../../supabase/sql/supabase-migration-invitatie-admin.sql',
  '../../../supabase/sql/supabase-migration-parola-organizator.sql',
  '../../../supabase/sql/supabase-migration-termene-pastrare.sql',
  '../../../supabase/sql/supabase-migration-bot-siguranta.sql',
  '../../../supabase/sql/supabase-migration-admin-noutati.sql',
  '../../../supabase/sql/supabase-migration-reguli-realizari.sql',
  '../../../supabase/sql/supabase-migration-oameni.sql',
  '../../../supabase/sql/supabase-migration-oameni-zile.sql',
  '../../../supabase/sql/supabase-migration-dupa-antrenament.sql',
  '../../../supabase/sql/supabase-migration-intreaba-in-privat.sql',
  '../../../supabase/sql/supabase-migration-mesaje.sql',
  '../../../supabase/sql/supabase-migration-sala-comanda-preluata.sql',
  '../../../supabase/sql/supabase-migration-loc-deja-luat.sql',
  '../../../supabase/sql/supabase-migration-o-singura-lista.sql',
  '../../../supabase/sql/supabase-migration-locul-pe-rand.sql',
].map(file => readFileSync(resolve(__dirname, file), 'utf8'));

const INFRASTRUCTURA = `
  create role anon nologin;
  create role authenticated nologin;
  -- bypassrls, ca in Supabase: cheia de service ocoleste RLS, iar functiile
  -- Edge se bazeaza pe asta ca sa scrie dupa lockdown-ul anti-bot.
  create role service_role nologin bypassrls;
  create schema extensions;
  create extension pgcrypto schema extensions;
  create schema runlift;
  grant usage on schema runlift to anon, authenticated, service_role;

  -- payments.recorded_by refera conturile Supabase Auth. Din ele ne trebuie
  -- doar cheia, ca sa existe tinta cheii externe.
  create schema auth;
  create table auth.users (id uuid primary key, email text, email_confirmed_at timestamptz, deleted_at timestamptz, banned_until timestamptz);
  create function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
  $$;

  -- Supabase Vault, fără criptare: testele verifică numai cine ajunge la cheie.
  create schema vault;
  create table vault.secrets (id uuid primary key default gen_random_uuid(), name text unique, description text, secret text);
  create view vault.decrypted_secrets as select id, name, description, secret as decrypted_secret from vault.secrets;
  create function vault.create_secret(new_secret text, new_name text, new_description text) returns uuid language sql as $$
    insert into vault.secrets (secret, name, description) values (new_secret, new_name, new_description) returning id;
  $$;

  create schema net;
  create table net._apeluri (id bigserial primary key, url text, body jsonb, headers jsonb, creat timestamptz default now());
  create function net.http_post(url text, body jsonb default '{}', params jsonb default '{}',
                                headers jsonb default '{}', timeout_milliseconds integer default 5000)
    returns bigint language sql as $$
      insert into net._apeluri (url, body, headers) values (url, body, headers) returning id;
    $$;
`;

/** Tabelele golite între teste. Cele de backup se golesc odată cu sursele. */
const TABELE = [
  'registrations',
  'registration_members',
  'registration_birthdays',
  'registrations_backup',
  'event_waitlist',
  'launch_notifications',
  'email_log',
  'email_templates',
  'admin_sessions',
  'admin_users',
  'admin_login_attempts',
  'admin_events',
  'app_config',
  'dezabonari',
  'event_config',
  'weekly_workout',
  'training_reels',
  'homepage_settings',
  'group_home_settings',
  'site_pages',
  'online_program',
  'member_challenges', 'member_passwords',
  'member_dashboards', 'member_link_codes', 'member_answers', 'member_results',
  'member_entry_codes', 'member_access_notices',
  'event_group_posts', 'event_group_answers', 'member_event_signups', 'member_goals',
  'watch_links', 'watch_states', 'watch_clients', 'watch_days', 'watch_workouts',
  'member_accounts', 'member_workouts', 'google_admin_links', 'google_proofs', 'google_member_sessions',
  'donation_months', 'donation_members', 'training_dm_log',
  'training_asks', 'training_ask_people', 'training_ratings', 'member_messages',
  'telegram_feedback_invites',
  'giveaway_entries',
  'giveaways',
];

/** Tabelele grupului de antrenament, din `public`. */
const TABELE_SALA = [
  'telegram_profile_welcomes',
  'trial_events', 'trial_reply_drafts', 'trial_invitations', 'trial_messages', 'trial_questions', 'trial_bookings', 'trial_prospects', 'trial_config',
  'members',
  'payments',
  'training_sessions',
  'attendance',
  'attendance_log',
  'bot_announcements',
  'bot_seen_updates',
  'bot_config',
  'bot_actions',
  'telegram_unmatched',
  'telegram_group_memberships',
  'inactivity_reviews',
  'telegram_feedback', 'telegram_member_profiles',
  'telegram_birthday_preferences', 'telegram_birthday_deliveries',
];

export const ADMIN_TOKEN = '11111111-1111-1111-1111-111111111111';

/** Parola operatorului creat de `reseteaza`. */
export const PAROLA_ADMIN = 'parola-de-test';

export type BazaTest = PGlite;

export const porneste = async ({ aplicaMigrari = true } = {}): Promise<BazaTest> => {
  const db = new PGlite({ extensions: { pgcrypto } });
  // Corpurile funcțiilor SQL se validează la creare, iar instantaneul le
  // încarcă înaintea tabelelor pe care le citesc.
  await db.exec('set check_function_bodies = off;');
  await db.exec(INFRASTRUCTURA);
  await db.exec(SCHEMA_SQL);
  await db.exec(SALA_SQL);
  if (aplicaMigrari) {
    for (const migrare of MIGRARI_NEAPLICATE) await db.exec(migrare);
  }
  return db;
};

export type Reper = {
  /** Ediția curentă (`current_event_edition`). */
  editie?: number;
  /** Numărul de locuri (`event_capacity`). */
  locuri?: number;
  /** Momentul până la care se poate înscrie cineva. */
  deadline?: string;
  /** Startul cursei. */
  start?: string;
};

/** Golește datele și repune reperele ediției. Se cheamă în `beforeEach`. */
export const reseteaza = async (db: BazaTest, r: Reper = {}): Promise<void> => {
  await db.exec('reset role');
  await db.exec(
    `truncate ${[...TABELE.map((t) => `runlift.${t}`), ...TABELE_SALA.map((t) => `public.${t}`)].join(', ')} cascade;
     truncate net._apeluri;
     insert into runlift.group_home_settings default values;`
  );
  const editie = r.editie ?? 7;
  /**
   * Reperele implicite se măsoară față de ACUM, nu scrise ca dată.
   *
   * Erau `2026-09-19T07:00:00+03:00` și deadline-ul cu o oră înainte — chiar
   * momentele ediției 7. Au ținut exact până în dimineața cursei: pe 19
   * septembrie, la 06:00, deadline-ul a trecut, `runlift.register()` a început
   * să răspundă `registration_closed`, iar seed-ul a picat în TOATE testele din
   * `business` și `drepturi` — inclusiv în cele despre RLS, care au nevoie doar
   * de un rând existent. Treizeci și trei de teste roșii fără ca vreo regulă să
   * se fi schimbat, și o dată pe zi de atunci înainte.
   *
   * Testele care au nevoie de o fereastră ÎNCHISĂ o cer explicit (`deadline` sau
   * `start` în 2020), deci relativul nu le atinge.
   */
  const start = r.start ?? new Date(Date.now() + 3_600_000).toISOString();
  const deadline = r.deadline ?? new Date(Date.now() + 1_800_000).toISOString();
  await db.query(
    `insert into runlift.app_config (key, value) values
       ('current_event_edition', $1), ('current_launch_edition', $1),
       ('event_capacity', $2), ('event_start', $3), ('registration_deadline', $4),
       -- Fara ele, escaladeaza() iese tacut pe prima ramura si niciun semnal
       -- catre operator nu pleaca, inclusiv in teste.
       ('operator_email', 'operator@exemplu.ro'), ('broadcast_secret', 'secret-test')
     on conflict (key) do update set value = excluded.value`,
    [String(editie), String(r.locuri ?? 30), start, deadline]
  );
  await db.query(
    `insert into runlift.event_config(editie,status,published_at,config)
       values($1,'published',now(),$2)`,
    [editie, JSON.stringify({ number:editie, launchAt:'2020-01-01T00:00:00', tz:'+00:00',
      start:new Date(start).toISOString().slice(0,19),durationHours:1,
      registrationDeadline:new Date(deadline).toISOString().slice(0,19) })]
  );
  // Un operator autentificat: RPC-urile de admin cer un token de sesiune viu.
  const user = await db.query<{ id: number }>(
    `insert into runlift.admin_users (username, password_hash)
     values ('operator', extensions.crypt($1, extensions.gen_salt('bf'))) returning id`,
    [PAROLA_ADMIN]
  );
  await db.query(
    `insert into runlift.admin_sessions (token, user_id, expires_at) values ($1, $2, now() + interval '1 hour')`,
    [ADMIN_TOKEN, user.rows[0].id]
  );
};

/** Rulează ceva sub un alt rol (anon/authenticated/service_role). */
export const caRol = async <T>(db: BazaTest, rol: string, f: () => Promise<T>): Promise<T> => {
  await db.exec(`set role ${rol}`);
  try {
    return await f();
  } finally {
    await db.exec('reset role');
  }
};

/** Apelurile pe care triggerele le-au făcut spre funcțiile Edge, prin pg_net. */
export const apeluriEdge = async (db: BazaTest): Promise<{ url: string; body: unknown }[]> =>
  (await db.query<{ url: string; body: unknown }>('select url, body from net._apeluri order by id')).rows;
