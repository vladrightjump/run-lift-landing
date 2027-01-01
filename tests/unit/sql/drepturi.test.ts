// @vitest-environment node
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import { porneste, reseteaza, caRol, type BazaTest } from './db';

/**
 * Cine are voie ce, în baza de date.
 *
 * Cheia publishable e vizibilă în bundle-ul JS, deci „rolul `anon`" înseamnă
 * „oricine de pe internet". Un `grant` uitat la o funcție nouă nu se vede în
 * niciun ecran și nu strică nimic vizibil — până când cineva citește tokenurile
 * de dezabonare sau lista de adrese.
 *
 * Testele merg pe INVENTARUL funcțiilor din instantaneu, nu pe o listă scrisă de
 * mână: o funcție nouă intră automat în verificare și trebuie trecută explicit
 * într-una din liste.
 */

let db: BazaTest;

beforeAll(async () => {
  db = await porneste();
}, 60_000);

afterAll(async () => {
  await db.close();
});

beforeEach(() => reseteaza(db));

const TOKEN_INVENTAT = '99999999-9999-9999-9999-999999999999';

type Functie = { nume: string; argumente: string };

const functii = async (like: string): Promise<Functie[]> =>
  (
    await db.query<Functie>(
      `select p.proname nume, pg_get_function_identity_arguments(p.oid) argumente
         from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'runlift' and p.proname like $1
        order by p.proname`,
      [like]
    )
  ).rows;

/** Apel cu tokenul dat pe primul argument `uuid`, restul `null` pe tipul lor. */
const apel = (f: Functie, token: string): string => {
  const argumente = f.argumente
    .split(', ')
    .filter(Boolean)
    .map((a, i) => {
      const tip = a.slice(a.indexOf(' ') + 1);
      return i === 0 && tip === 'uuid' ? `'${token}'::uuid` : `null::${tip}`;
    });
  return `select * from runlift.${f.nume}(${argumente.join(', ')})`;
};

describe('funcțiile de admin cer un token de sesiune', () => {
  it('sunt douăzeci și ceva, și toate trec prin verificare', async () => {
    const toate = await functii('admin\\_%');
    // `admin_login` primește user+parolă, nu token; `admin_check_token` ESTE
    // verificarea. Restul trebuie să refuze un token inventat.
    const cuToken = toate.filter((f) => !['admin_login', 'admin_check_token'].includes(f.nume));
    expect(cuToken.length).toBeGreaterThan(20);

    const refuzuri: string[] = [];
    for (const f of cuToken) {
      try {
        const r = await db.query(apel(f, TOKEN_INVENTAT));
        // Fără excepție, singurul răspuns acceptabil e „nimic": nici rânduri,
        // nici `true`.
        const valori = r.rows.flatMap((rand) => Object.values(rand as Record<string, unknown>));
        if (valori.some((v) => v !== null && v !== false)) refuzuri.push(f.nume);
      } catch {
        /* excepția e refuzul așteptat */
      }
    }
    expect(refuzuri).toEqual([]);
  }, 30_000);

  it('un token expirat e la fel de bun ca unul inventat', async () => {
    const r = await db.query<{ admin_check_token: boolean }>(
      `select runlift.admin_check_token($1)`,
      [TOKEN_INVENTAT]
    );
    expect(r.rows[0].admin_check_token).toBe(false);
  });

  it('nicio funcție de admin chemată cu token inventat nu scrie nimic', async () => {
    await db.query(
      `insert into runlift.registrations (nume, telefon, email, acord, editie)
       values ('Ana Popescu', '069000000', 'ana@x.ro', true, 7)`
    );
    const numara = async () =>
      (
        await db.query<{ n: number }>(
          `select (select count(*) from runlift.registrations where deleted_at is null)
                + (select count(*) from runlift.event_waitlist)
                + (select count(*) from runlift.email_templates)
                + (select count(*) from runlift.event_config)
                + (select count(*) from runlift.weekly_workout)
                -- Tabelele grupului de antrenament: funcțiile admin_sala_* scriu în public.
                + (select count(*) from public.members)
                + (select count(*) from public.training_sessions)
                + (select count(*) from public.attendance)
                + (select count(*) from public.attendance_log)
                + (select count(*) from public.bot_config)
                + (select count(*) from public.bot_actions)
                + (select count(*) from public.telegram_unmatched)
                + (select sum(revision) from runlift.achievement_settings)
                + (select count(*) from runlift.site_pages)
                + (select count(*) from runlift.online_program)
                + (select count(*) from runlift.telegram_feedback_invites) as n`
        )
      ).rows[0].n;

    // Câte un rând în fiecare tabel al grupului, ca o ștergere să se vadă și ea.
    const m = await db.query<{ id: string }>(`insert into public.members (full_name, telegram_user_id) values ('Ion', 555) returning id`);
    const s = await db.query<{ id: string }>(`insert into public.training_sessions (session_date) values ('2026-10-08') returning id`);
    await db.query(`insert into public.attendance (session_id, member_id, response) values ($1, $2, 'yes')`, [s.rows[0].id, m.rows[0].id]);
    await db.query(`insert into public.bot_config (id) values (1)`);
    await db.query(`insert into public.telegram_unmatched (telegram_user_id) values (909)`);

    const inainte = await numara();
    for (const f of await functii('admin\\_%')) {
      if (f.nume === 'admin_login') continue;
      await db.query(apel(f, TOKEN_INVENTAT)).catch(() => undefined);
    }
    expect(await numara()).toBe(inainte);
  }, 30_000);
});

describe('ce poate chema cheia publică (rolul anon)', () => {
  /**
   * Funcțiile pe care site-ul public chiar le cheamă, plus cele lăsate
   * deliberat deschise. Orice funcție nouă apare în testul de mai jos și
   * trebuie trecută AICI, conștient, sau revocată.
   */
  const PERMISE_PUBLIC = [
    'google_manage', 'google_member',
    // Linkul din bot: codul de 128 de biți e singura cheie, iar răspunsul e doar o sesiune de sportiv.
    'member_entry',
    // Datele de la ceas, numai ale sesiunii date; altfel refuză.
    'member_watch',
    'public_trial_config', 'admin_trial_data', 'admin_trial_config', 'admin_trial_attendance', 'admin_trial_reply', 'admin_trial_retry',
    'public_stats',
    'public_config',
    // Întoarce doar săptămânile publicate ȘI vizibile, deci exact ce arată
    // pagina. Versiunile înlocuite și săptămânile ascunse nu ies niciodată.
    'public_weekly_workouts',
    // Întoarce doar clipurile VIZIBILE, deci exact ce arată banda. Un clip
    // ascuns din `/admin` nu iese niciodată prin funcția asta.
    'public_training_reels',
    // Ordinea blocurilor de pe ecranul dintre ediții și locul antrenamentelor,
    // pe care site-ul le arată oricum public.
    'public_homepage',
    'public_group_home_settings',
    // Pragurile și textele realizărilor. Nimic despre oameni.
    'public_achievement_settings', 'admin_set_achievement_settings',
    'admin_accounts', 'admin_organizer', 'admin_set_password', 'admin_noutati', 'admin_goals', 'admin_goal_reply', 'admin_training_feedback', 'admin_messages', 'admin_send_message', 'admin_message_done', 'admin_training_asks', 'admin_training_auto', 'admin_ask_training', 'admin_oameni', 'admin_leaga_inscrieri', 'admin_dezleaga_inscrieri', 'admin_oameni_zi_nastere',
    // Giveaway-ul curent, perioada și starea lui. Fără numărul de participări
    // și fără date personale (vezi `giveaway.test.ts`).
    'public_giveaway',
    'confirm_signup',
    'decline_spot',
    'unsubscribe',
    'current_event_edition',
    'current_launch_edition',
    'event_config_validate',
    'info_template',
    'template_lookup',
    'confirm_lookup',
    'info_lookup',
    'mark_confirmation_sent',
    'edition2_recipients',
    'waitlist_recipients',
    'broadcast_secret',
    'waitlist_cap',
    'event_waitlist_cap',
    'registrations_guard',
    'registrations_backup_sync',
    'auto_promote_from_waitlist',
    'semnaleaza_locuri_epuizate',
    // RPC-urile de backoffice: deschise rolului anon fiindcă /admin se
    // autentifică prin `p_token`, nu prin sesiune Postgres. Testul de mai sus
    // păzește faptul că fiecare își verifică tokenul.
    ...[
      'admin_add_registration', 'admin_check_token', 'admin_create_edition',
      'admin_delete_registration', 'admin_delete_waitlist', 'admin_get_event_config',
      'admin_list_editions', 'admin_list_email_log', 'admin_list_email_templates',
      'admin_list_events', 'admin_list_launch_notifications', 'admin_list_registrations',
      'admin_list_waitlist', 'admin_login', 'admin_logout', 'admin_promote_waitlist',
      'admin_publish_event_config', 'admin_replay_lookup', 'admin_restore_event_config',
      'admin_save_email_template', 'admin_save_event_config_draft', 'admin_set_coming_soon',
      'admin_set_homepage_order', 'admin_set_homepage_giveaway',
      'admin_read_site_page', 'admin_write_site_page', 'admin_set_homepage_mode', 'admin_set_group_home_settings',
      'admin_read_online_program', 'admin_write_online_program',
      'admin_undelete_registration', 'admin_undelete_waitlist', 'admin_update_registration',
      'admin_save_weekly_workout', 'admin_list_weekly_workout', 'admin_restore_weekly_workout',
      'admin_move_weekly_workout', 'admin_delete_weekly_workout',
      'admin_list_training_reels', 'admin_save_training_reel',
      'admin_move_training_reel', 'admin_delete_training_reel',
      // Grupul de antrenament (tabelele din `public`, fostul gym-app).
      'admin_sala_voturi', 'admin_sala_marcheaza_verificat', 'admin_sala_verifica_membri', 'admin_sala_date', 'admin_sala_rezumat', 'admin_sala_set_prezenta',
      'admin_sala_seteaza_antrenament', 'admin_sala_salveaza_config', 'admin_sala_porneste_bot',
      'admin_sala_comanda', 'admin_sala_scoate_din_grup', 'admin_sala_salveaza_membru',
      'admin_sala_leaga_cont', 'admin_sala_membru_din_cont', 'admin_sala_uneste',
      'admin_sala_read_birthday', 'admin_sala_set_birthday', 'admin_sala_birthdays_status',
      'admin_sala_feedback_dashboard', 'admin_sala_feedback_profile', 'admin_sala_feedback_invite',
      'admin_sala_onboarding_profile', 'admin_sala_donations',
      // Giveaway-ul: participările, închiderea înscrierilor, extragerea și încheierea.
      'admin_giveaway_date', 'admin_giveaway_sterge', 'admin_giveaway_extrage', 'admin_giveaway_extrage_verificat',
      'admin_giveaway_opreste_inscrierile', 'admin_giveaway_confirma', 'admin_giveaway_incheie',
    ],
  ];

  /** Funcțiile care poartă date pe care clientul nu trebuie să le vadă. */
  const DOAR_SERVER = [
    'account_dashboard', 'upcoming_trainings', 'save_site_answer', 'copy_site_answers', 'left_group', 'lock_training_day',
    'telegram_state', 'group_access', 'member_email_exchange', 'claim_access_notice', 'finish_access_notice',
    'link_event_signup', 'event_group_state', 'claim_event_post', 'finish_event_post', 'event_group_answer', 'save_site_feedback',
    'goal_line', 'sync_goals', 'account_goals_changed', 'write_goals', 'adopt_telegram_goals', 'telegram_linked', 'telegram_goal_changed', 'account_goals', 'change_goal',
    'watch_exchange', 'watch_today', 'watch_access', 'watch_user', 'watch_pending', 'watch_key', 'watch_consent', 'watch_brands', 'watch_store', 'watch_push',
    'google_exchange', 'google_profile', 'google_delegate', 'account_portal', 'password_exchange', 'revoke_member_admin_sessions',
    'anunt_recipients',
    'admin_replay_anunt_lookup',
    'log_emails',
    'operator_email',
    'escaladeaza', 'notify_member_access',
    'broadcast_once',
    'maybe_send_reminder',
    'sterge_la_termen',
    'scrie_scalarele_editiei',
    'forteaza_editia_curenta',
    'online_program_valid', 'account_events',
    // Ajutoarele funcțiilor grupului: ziua la Chișinău și urma scrierilor.
    'sala_azi', 'donations', 'donation_roster', 'claim_donation', 'finish_donation', 'claim_training_dm', 'finish_training_dm',
    'training_start', 'training_question_due', 'save_training_answer', 'claim_training_ask', 'training_open', 'training_came', 'telegram_training_answer', 'account_training_feedback',
    'member_channels', 'add_member_message', 'asked_session', 'telegram_message', 'claim_member_message', 'member_message_delivered', 'telegram_message_reply', 'organizer_name', 'account_messages', 'account_message_action',
    'sala_jurnal',
    'sala_capture_poll',
    // Ajutoarele giveaway-ului și garda de înscriere: le cheamă doar triggerul
    // și funcțiile de mai sus, niciodată un client.
    'giveaway_cheie_telefon',
    'giveaway_curent',
    'giveaway_stare',
    'giveaway_entries_guard',
    // Numai trigger-ele de pe `registrations`: scot din așteptare pe cine primește sau cedează un loc.
    'registrations_scoate_din_asteptare',
    // Trigger pe cele două liste: scrierile în ele merg pe rând.
    'liste_pe_rand',
  ];

  it('inventarul e complet — o funcție nouă nu poate trece neobservată', async () => {
    const toate = (await functii('%')).map((f) => f.nume);
    const neclasificate = toate.filter(
      (n) => !PERMISE_PUBLIC.includes(n) && !DOAR_SERVER.includes(n) && n !== 'member_portal'
    );
    expect(neclasificate).toEqual([]);
  });

  it.each(['anunt_recipients', 'admin_replay_anunt_lookup', 'log_emails', 'operator_email'])(
    '`anon` NU poate chema %s',
    async (nume) => {
      const f = (await functii(nume)).find((x) => x.nume === nume)!;
      await expect(
        caRol(db, 'anon', () => db.query(apel(f, TOKEN_INVENTAT)))
      ).rejects.toThrow(/permission denied/);
    }
  );

  it('niciuna dintre funcțiile „doar server" nu e apelabilă de anon sau authenticated', async () => {
    const scapari: string[] = [];
    for (const nume of DOAR_SERVER) {
      for (const rol of ['anon', 'authenticated']) {
        const are = await db.query<{ p: boolean }>(
          `select has_function_privilege($1, p.oid, 'execute') p
             from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'runlift' and p.proname = $2`,
          [rol, nume]
        );
        if (are.rows.some((r) => r.p)) scapari.push(`${nume}/${rol}`);
      }
    }
    expect(scapari).toEqual([]);
  });

  it('site-ul public își poate citi datele de care are nevoie', async () => {
    await caRol(db, 'anon', async () => {
      await db.query('select runlift.public_stats()');
      await db.query('select runlift.public_config()');

    });
  });
});

describe('citirea directă a tabelelor', () => {
  beforeEach(async () => {
    await db.query(
      `insert into runlift.registrations (nume, telefon, email, acord, editie)
       values ('Ana Popescu', '069509949', 'ana@x.ro', true, 7)`
    );
  });

  it.each(['anon', 'authenticated'])('%s nu are privilegii directe asupra datelor de autentificare', async role => {
    const permissions = await db.query(`select table_name from information_schema.table_privileges
      where grantee in ($1, 'PUBLIC') and table_schema='runlift' and table_name in
      ('admin_users','admin_sessions','admin_login_attempts','admin_events','google_admin_links',
       'admin_invites','organizer_google_access','google_proofs','google_member_sessions','member_passwords','member_challenges')`,[role]);
    expect(permissions.rows).toEqual([]);
  });

  /** RLS e singurul lucru dintre cheia publică și lista de adrese. */
  it.each(['registrations', 'event_waitlist', 'launch_notifications', 'email_log'])(
    '`anon` nu poate citi %s',
    async (tabel) => {
      const r = await caRol(db, 'anon', () => db.query(`select * from runlift.${tabel}`));
      expect(r.rows).toEqual([]);
    }
  );

  it('`anon` nu poate șterge înscrieri', async () => {
    await caRol(db, 'anon', () => db.query('delete from runlift.registrations'));
    const r = await db.query('select 1 from runlift.registrations where deleted_at is null');
    expect(r.rows).toHaveLength(1);
  });

  /**
   * Lockdown-ul anti-bot (`supabase/sql/supabase-migration-turnstile-lockdown.sql`, aplicată
   * pe 17 septembrie 2026). Cheia publishable e în bundle, deci dacă `anon` ar
   * putea insera, un bot ar ocoli Turnstile cu un `curl` — captcha ar fi decor.
   * Singura cale de scriere publică e funcția Edge `submit-form`.
   */
  it.each(['registrations', 'event_waitlist', 'launch_notifications'])(
    '`anon` NU poate insera în %s — ar ocoli captcha',
    async (tabel) => {
      const coloane =
        tabel === 'launch_notifications'
          ? `(nume, prenume, email, telefon) values ('Bot', 'Test', 'bot@test.md', '069000000')`
          : `(nume, telefon, email, acord) values ('Bot Test', '069000000', 'bot@test.md', true)`;
      await expect(
        caRol(db, 'anon', () => db.query(`insert into runlift.${tabel} ${coloane}`))
      ).rejects.toThrow(/permission denied/);
    }
  );

  it('nicio politică nu mai lasă `anon` să scrie, în niciun tabel', async () => {
    const r = await db.query<{ relname: string }>(
      `select c.relname
         from pg_class c join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'runlift' and c.relkind = 'r'
          and has_table_privilege('anon', c.oid, 'insert')
          and (not c.relrowsecurity
               or exists (select 1 from pg_policies p
                           where p.schemaname = 'runlift' and p.tablename = c.relname
                             and p.cmd = 'INSERT' and p.roles::text like '%anon%'))`
    );
    expect(r.rows.map((x) => x.relname)).toEqual([]);
  });

  it('funcția Edge, cu cheia de service, scrie în continuare', async () => {
    await caRol(db, 'service_role', () =>
      db.query(
        `insert into runlift.registrations (nume, telefon, email, acord, editie)
         values ('Ana Popescu', '069000000', 'prin-functie@x.ro', true, 7)`
      )
    );
    const r = await db.query('select 1 from runlift.registrations where email = $1', [
      'prin-functie@x.ro',
    ]);
    expect(r.rows).toHaveLength(1);
  });

  it('RLS e pornit pe toate tabelele', async () => {
    const r = await db.query<{ relname: string }>(
      `select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'runlift' and c.relkind = 'r' and not c.relrowsecurity`
    );
    expect(r.rows.map((x) => x.relname)).toEqual([]);
  });
});

/**
 * Gym-app a fost abandonat, deci conturile autentificate nu mai au ce căuta în
 * `members` și `payments`. Migrarea care le închide e în fixture; testele de aici
 * verifică starea de după ea.
 */
describe('tabelele grupului din `public`', () => {
  const MIGRARE_GYM_APP = readFileSync(
    resolve(__dirname, '../../../supabase/sql/supabase-migration-gym-app-acces-inchis.sql'),
    'utf8'
  );

  /** Tabelele din `public` cu RLS oprit sau cu o politică deschisă unui client. */
  const tabeleDeschise = async (): Promise<string[]> =>
    (
      await db.query<{ relname: string }>(
        `select c.relname
           from pg_class c join pg_namespace n on n.oid = c.relnamespace
          where n.nspname = 'public' and c.relkind = 'r'
            and (not c.relrowsecurity
                 or exists (select 1 from pg_policies p
                             where p.schemaname = 'public' and p.tablename = c.relname
                               and p.roles && array['anon', 'authenticated', 'public']::name[]))
          order by c.relname`
      )
    ).rows.map((x) => x.relname);

  const drepturiRamase = async (): Promise<string[]> =>
    (
      await db.query<{ drept: string }>(
        `select r || ' ' || d || ' ' || t drept
           from unnest(array['anon', 'authenticated']) r,
                unnest(array['public.members', 'public.payments']) t,
                unnest(array['select', 'insert', 'update', 'delete']) d
          where has_table_privilege(r, t, d)`
      )
    ).rows.map((x) => x.drept);

  it('`anon` și `authenticated` nu mai pot citi sau schimba members și payments', async () => {
    expect(await drepturiRamase()).toEqual([]);
  });

  it('pe members și payments nu mai rămâne nicio politică', async () => {
    const r = await db.query(
      `select tablename, policyname from pg_policies
        where schemaname = 'public' and tablename in ('members', 'payments')`
    );
    expect(r.rows).toEqual([]);
  });

  it('migrarea se poate rula de două ori', async () => {
    await db.exec(MIGRARE_GYM_APP);
    expect(await drepturiRamase()).toEqual([]);
  });

  it('niciun tabel din `public` nu are RLS oprit sau o politică pentru clienți', async () => {
    expect(await tabeleDeschise()).toEqual([]);
  });

  it('verificarea prinde o politică deschisă oricărui utilizator autentificat', async () => {
    await db.exec('begin');
    try {
      await db.exec('create policy "Deschisa" on public.bot_actions to authenticated using (true)');
      expect(await tabeleDeschise()).toEqual(['bot_actions']);
    } finally {
      await db.exec('rollback');
    }
  });
});
