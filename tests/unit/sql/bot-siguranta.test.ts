// @vitest-environment node
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import { porneste, reseteaza, caRol, ADMIN_TOKEN, type BazaTest } from './db';

/**
 * Update-urile de organizator văzute de bot: un `update_id` se scrie o singură
 * dată, numai cu cheia de service, iar din browser tabelul nu se vede deloc.
 * Coada botului: o comandă se preia o singură dată, iar una preluată și
 * neîncheiată în 5 minute devine „neconfirmat", fără reluare.
 */

const MIGRARE = readFileSync(resolve(__dirname, '../../../supabase/sql/supabase-migration-bot-siguranta.sql'), 'utf8');

let db: BazaTest;

beforeAll(async () => {
  db = await porneste();
}, 60_000);

afterAll(async () => {
  await db.close();
});

beforeEach(() => reseteaza(db));

describe('public.bot_seen_updates', () => {
  it('service_role scrie un update o singură dată și îl citește', async () => {
    await caRol(db, 'service_role', () => db.exec('insert into public.bot_seen_updates (update_id) values (41)'));
    await expect(caRol(db, 'service_role', () => db.exec('insert into public.bot_seen_updates (update_id) values (41)')))
      .rejects.toThrow(/duplicate key/);
    const { rows } = await caRol(db, 'service_role', () =>
      db.query<{ update_id: string }>('select update_id::text from public.bot_seen_updates'));
    expect(rows).toEqual([{ update_id: '41' }]);
  });

  it('anon și authenticated nu citesc și nu scriu', async () => {
    for (const rol of ['anon', 'authenticated']) {
      await expect(caRol(db, rol, () => db.query('select * from public.bot_seen_updates')))
        .rejects.toThrow(/permission denied/);
      await expect(caRol(db, rol, () => db.exec('insert into public.bot_seen_updates (update_id) values (1)')))
        .rejects.toThrow(/permission denied/);
    }
  });

  it('migrarea se poate rula din nou', async () => {
    await caRol(db, 'service_role', () => db.exec('insert into public.bot_seen_updates (update_id) values (7)'));
    await db.exec(MIGRARE);
    const { rows } = await db.query('select update_id from public.bot_seen_updates');
    expect(rows).toHaveLength(1);
  });
});

type Comanda = { id: string; action: string; status: string; result: string | null };

const pune = async (actiune: string, preluata = 'null'): Promise<string> =>
  (await db.query<{ id: string }>(
    `insert into public.bot_actions (action, claimed_at) values ($1, ${preluata}) returning id`, [actiune],
  )).rows[0].id;

const preia = async (): Promise<Comanda[]> =>
  (await caRol(db, 'service_role', () =>
    db.query<Comanda>('select id, action, status, result from public.bot_claim_actions(20)'))).rows;

const incheie = (id: string, ok: boolean) => caRol(db, 'service_role', () =>
  db.query('select public.bot_finish_action($1, $2, $3)', [id, ok, ok ? 'message sent' : 'send failed']));

const stare = async (id: string) =>
  (await db.query<{ status: string; result: string | null }>(
    'select status, result from public.bot_actions where id = $1', [id])).rows[0];

describe('coada botului: preluare și încheiere', () => {
  it('o comandă se preia o singură dată, apoi se încheie', async () => {
    const id = await pune('send_message');
    expect(await preia()).toEqual([{ id, action: 'send_message', status: 'pending', result: null }]);
    expect(await preia()).toEqual([]);
    await incheie(id, true);
    expect(await stare(id)).toEqual({ status: 'done', result: 'message sent' });
  });

  it('una preluată acum 6 minute devine „neconfirmat" și nu se mai preia', async () => {
    const id = await pune('send_message', "now() - interval '6 minutes'");
    expect(await preia()).toEqual([{ id, action: 'send_message', status: 'failed', result: 'neconfirmat' }]);
    expect(await stare(id)).toEqual({ status: 'failed', result: 'neconfirmat' });
    expect(await preia()).toEqual([]);
  });

  it('încheierea unui rând nepreluat nu schimbă nimic', async () => {
    const id = await pune('send_message');
    await incheie(id, true);
    expect(await stare(id)).toEqual({ status: 'pending', result: null });
  });

  // `processed_at` se mută în trecut, ca o rescriere să se vadă oricât de apropiate ar fi apelurile.
  const invecheste = (id: string) => db.query(
    "update public.bot_actions set processed_at = now() - interval '1 hour' where id = $1", [id]);
  const rand = async (id: string) => (await db.query<{ status: string; result: string | null; processed_at: string }>(
    'select status, result, processed_at::text from public.bot_actions where id = $1', [id])).rows[0];

  it('o încheiere repetată nu rescrie o comandă încheiată', async () => {
    const id = await pune('send_message');
    await preia();
    await incheie(id, true);
    await invecheste(id);
    const inainte = await rand(id);
    expect(inainte).toMatchObject({ status: 'done', result: 'message sent' });
    await incheie(id, false);
    expect(await rand(id)).toEqual(inainte);
  });

  it('o încheiere întârziată nu face „done" dintr-o comandă „neconfirmat"', async () => {
    const id = await pune('send_message', "now() - interval '6 minutes'");
    await preia();
    await invecheste(id);
    const inainte = await rand(id);
    expect(inainte).toMatchObject({ status: 'failed', result: 'neconfirmat' });
    await incheie(id, true);
    expect(await rand(id)).toEqual(inainte);
  });

  it('adminul vede comanda preluată tot în așteptare și nu o pune a doua oară', async () => {
    const id = await pune('send_poll');
    await preia();
    const r = await db.query<{ r: string }>("select runlift.admin_sala_comanda($1, 'send_poll', null) as r", [ADMIN_TOKEN]);
    expect(r.rows[0].r).toBe(id);
  });

  it('anon și authenticated nu preiau și nu încheie; service_role da', async () => {
    const id = await pune('send_message');
    for (const rol of ['anon', 'authenticated']) {
      await expect(caRol(db, rol, () => db.query('select * from public.bot_claim_actions(20)')))
        .rejects.toThrow(/permission denied/);
      await expect(caRol(db, rol, () => db.query('select public.bot_finish_action($1, true, null)', [id])))
        .rejects.toThrow(/permission denied/);
    }
    expect(await preia()).toHaveLength(1);
    await incheie(id, false);
    expect(await stare(id)).toEqual({ status: 'failed', result: 'send failed' });
  });
});
