// @vitest-environment node
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ADMIN_TOKEN, caRol, porneste, reseteaza, type BazaTest } from './db';

let db: BazaTest;
beforeAll(async () => { db = await porneste(); }, 60_000);
afterAll(async () => { await db.close(); });
beforeEach(() => reseteaza(db));

const valid = (token: string) => caRol(db, 'anon', async () =>
  (await db.query<{ ok: boolean }>('select runlift.admin_check_token($1) ok', [token])).rows[0].ok);
const admin = async (set: string) => {
  await db.query(`update runlift.admin_sessions set ${set} where token=$1`, [ADMIN_TOKEN]);
};
const ramas = async (tabel: string, token: string) => (await db.query<{ ore: number }>(
  `select (extract(epoch from expires_at-now())/3600)::float8 ore from runlift.${tabel} where token=$1`, [token])).rows[0].ore;

describe('sesiunea organizatorului', () => {
  it('se prelungește cu 2 ore la fiecare cerere, dar nu trece de 12 ore de la autentificare', async () => {
    await admin("expires_at=now()+interval '5 minutes'");
    expect(await valid(ADMIN_TOKEN)).toBe(true);
    expect(await ramas('admin_sessions', ADMIN_TOKEN)).toBeCloseTo(2, 1);
    await admin("created_at=now()-interval '11 hours'");
    expect(await valid(ADMIN_TOKEN)).toBe(true);
    expect(await ramas('admin_sessions', ADMIN_TOKEN)).toBeCloseTo(1, 1);
  });

  it('expiră după 2 ore fără activitate și nu mai poate fi reînviată', async () => {
    await admin("expires_at=now()-interval '1 second'");
    expect(await valid(ADMIN_TOKEN)).toBe(false);
    expect(await ramas('admin_sessions', ADMIN_TOKEN)).toBeLessThan(0);
  });

  it('expiră la 12 ore de la autentificare chiar dacă e folosită', async () => {
    await admin("created_at=now()-interval '12 hours'");
    expect(await valid(ADMIN_TOKEN)).toBe(false);
  });

  // Ca PostgREST: o funcție care nu e VOLATILE rulează într-o tranzacție read-only.
  it.each(['admin_sala_date', 'admin_trial_data', 'admin_sala_rezumat'])(
    'se prelungește și prin citirea %s, chemată ca prin API', async (functie) => {
      await admin("expires_at=now()+interval '5 minutes'");
      const { rows: [{ v }] } = await db.query<{ v: string }>(
        "select provolatile v from pg_proc where oid=('runlift.'||$1||'(uuid)')::regprocedure", [functie]);
      await db.transaction(async (tx) => {
        if (v !== 'v') await tx.exec('set transaction read only');
        await tx.exec('set local role anon');
        await tx.query(`select runlift.${functie}($1)`, [ADMIN_TOKEN]);
      });
      expect(await ramas('admin_sessions', ADMIN_TOKEN)).toBeCloseTo(2, 1);
    });

  it('nicio funcție care prelungește sesiunea nu e STABLE: API-ul ar rula-o read-only', async () => {
    const { rows } = await db.query<{ functie: string }>(
      `select oid::regprocedure::text functie from pg_proc
        where pronamespace='runlift'::regnamespace and provolatile<>'v'
          and prosrc ~ '\\m(admin_check_token|google_member)\\s*\\(' order by 1`);
    expect(rows.map((r) => r.functie)).toEqual([]);
  });

  it('o sesiune nouă începe cu 2 ore', async () => {
    const { rows: [{ id }] } = await db.query<{ id: number }>('select id from runlift.admin_users limit 1');
    const { rows: [{ token }] } = await db.query<{ token: string }>(
      'insert into runlift.admin_sessions(user_id) values($1) returning token', [id]);
    expect(await ramas('admin_sessions', token)).toBeCloseTo(2, 1);
  });
});

describe('sesiunea sportivului', () => {
  let token: string;
  beforeEach(async () => {
    const uid = crypto.randomUUID();
    await db.query(
      "insert into runlift.member_accounts(user_id,first_name,last_name,member_email) values($1,'Ana','Pop','ana@gmail.com')",
      [uid]);
    token = (await db.query<{ token: string }>(
      'insert into runlift.google_member_sessions(user_id) values($1) returning token', [uid])).rows[0].token;
  });
  const citeste = () => caRol(db, 'anon', () =>
    db.query("select runlift.google_member($1,'read') result", [token]));
  const sesiune = (set: string) =>
    db.query(`update runlift.google_member_sessions set ${set} where token=$1`, [token]);

  it('începe cu 7 zile și se prelungește la fiecare cerere, până la 30 de zile', async () => {
    expect(await ramas('google_member_sessions', token)).toBeCloseTo(7 * 24, 0);
    await sesiune("expires_at=now()+interval '1 hour'");
    await citeste();
    expect(await ramas('google_member_sessions', token)).toBeCloseTo(7 * 24, 0);
    await sesiune("created_at=now()-interval '28 days'");
    await citeste();
    expect(await ramas('google_member_sessions', token)).toBeCloseTo(2 * 24, 0);
  });

  it('expiră după 7 zile fără activitate sau la 30 de zile de la autentificare', async () => {
    await sesiune("expires_at=now()-interval '1 second'");
    await expect(citeste()).rejects.toThrow('invalid_token');
    await sesiune("expires_at=now()+interval '1 day', created_at=now()-interval '30 days'");
    await expect(citeste()).rejects.toThrow('invalid_token');
  });
});
