// @vitest-environment node
import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import { porneste, reseteaza, caRol, type BazaTest } from './db';

/**
 * Rezervările anunțurilor botului (pragurile și rezumatul lunar): o cheie se
 * poate lua o singură dată, iar din browser tabelul nu se vede deloc.
 */

let db: BazaTest;

beforeAll(async () => {
  db = await porneste();
}, 60_000);

afterAll(async () => {
  await db.close();
});

beforeEach(() => reseteaza(db));

describe('public.bot_announcements', () => {
  it('o cheie se rezervă o singură dată', async () => {
    await caRol(db, 'service_role', () =>
      db.exec(`insert into public.bot_announcements (key, kind) values ('recap:2026-11', 'monthly_recap')`));
    await expect(caRol(db, 'service_role', () =>
      db.exec(`insert into public.bot_announcements (key, kind) values ('recap:2026-11', 'monthly_recap')`)))
      .rejects.toThrow(/duplicate key/);
    await caRol(db, 'service_role', () =>
      db.exec(`update public.bot_announcements set outcome = 'sent' where key = 'recap:2026-11'`));
    const { rows } = await db.query<{ outcome: string }>('select outcome from public.bot_announcements');
    expect(rows).toEqual([{ outcome: 'sent' }]);
  });

  it('refuză un tip necunoscut', async () => {
    await expect(db.exec(`insert into public.bot_announcements (key, kind) values ('x', 'altceva')`))
      .rejects.toThrow(/check constraint/);
  });

  it('anon și authenticated nu citesc și nu scriu', async () => {
    for (const rol of ['anon', 'authenticated']) {
      await expect(caRol(db, rol, () => db.query('select * from public.bot_announcements')))
        .rejects.toThrow(/permission denied/);
      await expect(caRol(db, rol, () =>
        db.exec(`insert into public.bot_announcements (key, kind) values ('k', 'milestone')`)))
        .rejects.toThrow(/permission denied/);
    }
  });
});
