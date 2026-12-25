// @vitest-environment node
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { apeluriEdge, caRol, porneste, reseteaza, type BazaTest } from './db';

/** Ștergerea la termenele din politică (`supabase/sql/supabase-migration-termene-pastrare.sql`). */

let db: BazaTest;
beforeAll(async () => {
  db = await porneste();
}, 60_000);
afterAll(() => db.close());
beforeEach(() => reseteaza(db));

const sterge = async () =>
  (await db.query<{ r: Record<string, number> }>('select runlift.sterge_la_termen() r')).rows[0].r;

/** Evenimentul unei ediții, pus la distanța cerută de termenul de 2 ani. */
const eveniment = (editie: number, fataDeTermen: string) =>
  db.query(
    `insert into runlift.event_config (editie, status, config)
     values ($1, 'superseded', jsonb_build_object('tz', '+00:00', 'start',
       to_char((now() at time zone 'utc') - interval '2 years' + $2::interval, 'YYYY-MM-DD"T"HH24:MI:SS')))`,
    [editie, fataDeTermen]
  );

/** Triggerele pun ediția curentă la inserare, deci ediția veche se pune după. */
const inscriere = async (email: string, editie: number, vechime = '2 years 10 days') => {
  const r = await db.query<{ id: string }>(
    `insert into runlift.registrations (nume, telefon, email, acord) values ('Ana Popescu', '069509949', $1, true) returning id`,
    [email]
  );
  await db.query('update runlift.registrations set editie = $2, created_at = now() - $3::interval where id = $1', [r.rows[0].id, editie, vechime]);
  return r.rows[0].id;
};
const asteptare = async (email: string, editie: number) => {
  const r = await db.query<{ id: string }>(
    `insert into runlift.event_waitlist (nume, telefon, email) values ('Ion Rusu', '069111222', $1) returning id`, [email]
  );
  await db.query(`update runlift.event_waitlist set editie = $2, created_at = now() - interval '2 years 10 days' where id = $1`, [r.rows[0].id, editie]);
};
const emailuri = async (tabel: string) =>
  (await db.query<{ email: string }>(`select email from runlift.${tabel} order by email`)).rows.map((r) => r.email);

describe('înscrierile, la 2 ani după eveniment', () => {
  it('pleacă din toate listele la termen și rămân cu o zi înainte', async () => {
    await eveniment(1, '-1 day');
    await eveniment(2, '1 day');
    for (const [email, editie] of [['vechi@x.ro', 1], ['recent@x.ro', 2]] as const) {
      await inscriere(email, editie);
      await asteptare(email, editie);
    }

    expect(await sterge()).toMatchObject({ registrations: 1, registrations_backup: 1, event_waitlist: 1 });
    for (const tabel of ['registrations', 'registrations_backup', 'event_waitlist']) {
      expect(await emailuri(tabel)).toEqual(['recent@x.ro']);
    }
  });

  it('un rând rămas numai în copie pleacă la același termen', async () => {
    await eveniment(1, '-1 day');
    const id = await inscriere('vechi@x.ro', 1);
    await db.query('delete from runlift.registrations where id = $1', [id]);
    expect(await emailuri('registrations_backup')).toEqual(['vechi@x.ro']);
    await sterge();
    expect(await emailuri('registrations_backup')).toEqual([]);
  });

  it('un eveniment mutat se socotește după ultima dată', async () => {
    await eveniment(1, '-1 day');
    await eveniment(1, '5 days');
    await inscriere('mutat@x.ro', 1);
    await sterge();
    expect(await emailuri('registrations')).toEqual(['mutat@x.ro']);
  });

  it('o ediție fără dată așteaptă încă 30 de zile după ultima înscriere', async () => {
    await inscriere('la-timp@x.ro', 1, '2 years 29 days');
    await inscriere('trecut@x.ro', 2, '2 years 31 days');
    await sterge();
    expect(await emailuri('registrations')).toEqual(['la-timp@x.ro']);
  });

  it('jurnalul adminului păstrează fapta, fără nume și email', async () => {
    await eveniment(1, '-1 day');
    await inscriere('vechi@x.ro', 1);
    await db.query(`insert into runlift.admin_events (tip, detaliu) values
      ('renuntare', '{"id":"a","nume":"Ana","email":"vechi@x.ro","editie":1}'),
      ('renuntare', '{"id":"b","nume":"Ion","email":"ion@x.ro","editie":7}')`);
    await sterge();
    const r = await db.query<{ detaliu: unknown }>(`select detaliu from runlift.admin_events order by detaliu->>'id'`);
    expect(r.rows.map((x) => x.detaliu)).toEqual([
      { id: 'a', editie: 1 },
      { id: 'b', nume: 'Ion', email: 'ion@x.ro', editie: 7 },
    ]);
  });

  it('cine s-a dezabonat nu primește iar anunțuri, dar primește reminderele cursei la care vine', async () => {
    await eveniment(1, '-1 day');
    const id = await inscriere('Ana@x.ro', 1);
    await db.query('update runlift.registrations set dezabonat_la = now() where id = $1', [id]);
    await sterge();
    await inscriere('ana@x.ro', 7, '1 day');
    await inscriere('ion@x.ro', 7, '1 day');
    expect((await db.query('select email from runlift.edition2_recipients() order by email')).rows).toEqual([{ email: 'ana@x.ro' }, { email: 'ion@x.ro' }]);

    // La ediția următoare, amândoi sunt foști participanți.
    await db.query(`update runlift.app_config set value = '8' where key = 'current_event_edition'`);
    expect((await db.query('select email from runlift.anunt_recipients()')).rows).toEqual([{ email: 'ion@x.ro' }]);
  });

  it('adresa nu rămâne în alertele către organizator', async () => {
    await eveniment(1, '-1 day');
    await inscriere('vechi@x.ro', 1);
    for (const [email, editie] of [['vechi@x.ro', 1], ['nou@x.ro', 7]] as const) {
      await db.query(`insert into runlift.admin_events (tip, detaliu)
        values ('escaladare', jsonb_build_object('tip', 'promovare', 'cheie', $1::text, 'editie', $2::int))`, [email, editie]);
      await db.query('select runlift.broadcast_once($1)', [`alert_ed${editie}_promovare_${email}`]);
    }
    await sterge();
    const ramase = await db.query<{ t: string }>(`select detaliu::text t from runlift.admin_events
      union all select key from runlift.app_config`);
    const text = ramase.rows.map((r) => r.t).join(' ');
    expect(text).not.toContain('vechi@x.ro');
    expect(text.match(/nou@x\.ro/g)).toHaveLength(2);
  });

  it('înscrierile legate de conturi pleacă la același termen', async () => {
    await eveniment(1, '-1 day');
    await eveniment(2, '1 day');
    await db.query(`with cont as (insert into runlift.member_accounts (user_id) values (gen_random_uuid()) returning user_id)
      insert into runlift.member_event_signups (user_id, edition, email)
      select user_id, e.editie, e.email from cont, (values (1, 'vechi@x.ro'), (2, 'recent@x.ro')) e(editie, email)`);
    expect(await sterge()).toMatchObject({ member_event_signups: 1 });
    expect(await emailuri('member_event_signups')).toEqual(['recent@x.ro']);
  });

  it('nu promovează pe nimeni și nu trimite emailuri', async () => {
    await eveniment(1, '-1 day');
    await inscriere('vechi@x.ro', 1);
    await db.query(`insert into runlift.event_waitlist (nume, telefon, email) values ('Ion Rusu', '069111222', 'asteapta@x.ro')`);
    await db.exec('truncate net._apeluri');
    await sterge();
    expect(await emailuri('event_waitlist')).toEqual(['asteapta@x.ro']);
    expect(await emailuri('registrations')).toEqual([]);
    expect(await apeluriEdge(db)).toEqual([]);
  });
});

it('emailurile trimise pleacă la 1 an', async () => {
  await db.query(`insert into runlift.email_log (email, mod, status, created_at) values
    ('vechi@x.ro', 'confirm', 'sent', now() - interval '1 year 1 day'),
    ('recent@x.ro', 'confirm', 'sent', now() - interval '1 year' + interval '1 day')`);
  expect(await sterge()).toMatchObject({ email_log: 1 });
  expect(await emailuri('email_log')).toEqual(['recent@x.ro']);
});

it.each(['anon', 'authenticated', 'service_role'])('%s nu poate porni ștergerea', async (rol) => {
  await expect(caRol(db, rol, sterge)).rejects.toThrow(/permission denied/);
});
