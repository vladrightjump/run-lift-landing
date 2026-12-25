// @vitest-environment node
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import { porneste, reseteaza, caRol, type BazaTest } from './db';

/**
 * Update-urile de organizator văzute de bot: un `update_id` se scrie o singură
 * dată, numai cu cheia de service, iar din browser tabelul nu se vede deloc.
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
