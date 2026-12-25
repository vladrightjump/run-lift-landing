// @vitest-environment node
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { caRol, porneste, type BazaTest } from './db';

/**
 * Accesul la membri și plăți numai pentru conturile numite
 * (`supabase/sql/supabase-migration-gym-staff.sql`).
 *
 * Politicile de dinainte se scriu aici, ca testul să țină și după ce instantaneul
 * va conține migrarea. La fel drepturile implicite Supabase, care lipsesc din PGlite.
 */

const MIGRARE = readFileSync(resolve(__dirname, '../../../supabase/sql/supabase-migration-gym-staff.sql'), 'utf8');
const INCHIDERE = readFileSync(resolve(__dirname, '../../../supabase/sql/supabase-migration-gym-app-acces-inchis.sql'), 'utf8');
const INAINTE = `
  drop policy if exists "Gym staff members" on public.members;
  drop policy if exists "Gym staff payments" on public.payments;
  drop function if exists public.is_gym_staff();
  drop table if exists public.gym_staff;
  drop policy if exists "Authenticated write members" on public.members;
  drop policy if exists "Authenticated write payments" on public.payments;
  create policy "Authenticated write members" on public.members for all to authenticated using (true) with check (true);
  create policy "Authenticated write payments" on public.payments for all to authenticated using (true) with check (true);
  grant all on public.members, public.payments, public.monthly_summary to anon, authenticated;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
`;
const ORGANIZATOR = '22222222-2222-2222-2222-222222222222';
const STRAIN = '33333333-3333-3333-3333-333333333333';
const SPORTIV = '44444444-4444-4444-4444-444444444444';
const TABELE = ['members', 'payments'] as const;

let db: BazaTest;
let membru: string;

/** Rulează o cerere ca un cont logat în gym-app. */
const caCont = async <T>(id: string, f: () => Promise<T>): Promise<T> => {
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [id]);
  return caRol(db, 'authenticated', f);
};
const randuri = async (tabel: string) => (await db.query(`select 1 from public.${tabel}`)).rows.length;

beforeAll(async () => {
  db = await porneste({ aplicaMigrari: false });
  await db.exec(INAINTE);
  await db.query('insert into auth.users (id) values ($1), ($2)', [ORGANIZATOR, SPORTIV]);
  await db.query('insert into runlift.member_accounts (user_id, auth_id) values ($1, $1)', [SPORTIV]);
  membru = (await db.query<{ id: string }>(
    `insert into public.members (full_name) values ('Ana Popescu') returning id`
  )).rows[0].id;
  await db.query('insert into public.payments (member_id, amount) values ($1, 100)', [membru]);
}, 60_000);
afterAll(() => db.close());

describe('accesul la membri și plăți', () => {
  it('înainte de migrare, orice cont citește tot', async () => {
    for (const tabel of TABELE) expect(await caCont(STRAIN, () => randuri(tabel))).toBe(1);
  });

  describe('după migrare', () => {
    beforeAll(async () => {
      await db.exec(MIGRARE);
      await db.query('insert into auth.users (id) values ($1)', [STRAIN]);
      // A doua rulare nu are voie să primească un cont apărut între timp.
      await db.exec(MIGRARE);
    });

    it('un cont existent lucrează ca înainte', async () => {
      await caCont(ORGANIZATOR, async () => {
        for (const tabel of TABELE) expect(await randuri(tabel)).toBe(1);
        expect(await randuri('monthly_summary')).toBeGreaterThan(0);
        const nou = await db.query<{ id: string }>(`insert into public.members (full_name) values ('Ion Rusu') returning id`);
        const id = nou.rows[0].id;
        const plata = await db.query<{ id: string }>(
          `insert into public.payments (member_id, amount) values ($1, 50) returning id`, [id]
        );
        expect((await db.query('update public.payments set amount = 60 where id = $1 returning id', [plata.rows[0].id])).rows).toHaveLength(1);
        expect((await db.query('delete from public.payments where id = $1 returning id', [plata.rows[0].id])).rows).toHaveLength(1);
        expect((await db.query(`update public.members set full_name = 'Ion R.' where id = $1 returning id`, [id])).rows).toHaveLength(1);
        expect((await db.query('delete from public.members where id = $1 returning id', [id])).rows).toHaveLength(1);
      });
    });

    it.each([['nou', STRAIN], ['de sportiv', SPORTIV]])('un cont %s nu vede și nu schimbă nimic', async (_, cont) => {
      await caCont(cont, async () => {
        for (const tabel of [...TABELE, 'monthly_summary']) expect(await randuri(tabel)).toBe(0);
        expect((await db.query(`update public.members set full_name = 'X' returning id`)).rows).toEqual([]);
        expect((await db.query('delete from public.payments returning id')).rows).toEqual([]);
        await expect(db.query(`insert into public.members (full_name) values ('X')`)).rejects.toThrow(/row-level security/);
        await expect(
          db.query('insert into public.payments (member_id, amount) values ($1, 1)', [membru])
        ).rejects.toThrow(/row-level security/);
      });
    });

    it('un cont nu se poate numi singur și nu poate goli tabelele', async () => {
      await caCont(STRAIN, async () => {
        await expect(db.query('insert into public.gym_staff (user_id) values ($1)', [STRAIN])).rejects.toThrow(/permission denied/);
        await expect(db.query('select 1 from public.gym_staff')).rejects.toThrow(/permission denied/);
        for (const tabel of ['payments', 'gym_staff']) {
          await expect(db.query(`truncate public.${tabel}`)).rejects.toThrow(/permission denied/);
        }
      });
    });

    it.each([...TABELE, 'monthly_summary', 'gym_staff'])('cheia publică nu ajunge la %s', async (tabel) => {
      await expect(caRol(db, 'anon', () => randuri(tabel))).rejects.toThrow(/permission denied/);
    });

    describe('apoi închiderea completă, la oprirea gym-app', () => {
      beforeAll(async () => {
        await db.exec(INCHIDERE);
      });

      it('nu rămâne nicio politică pe members și payments', async () => {
        const r = await db.query(
          `select policyname from pg_policies where schemaname = 'public' and tablename in ('members', 'payments')`
        );
        expect(r.rows).toEqual([]);
      });

      it.each([...TABELE, 'monthly_summary'])('nici un cont numit nu mai ajunge la %s', async (tabel) => {
        await expect(caCont(ORGANIZATOR, () => randuri(tabel))).rejects.toThrow(/permission denied/);
      });
    });
  });
});
