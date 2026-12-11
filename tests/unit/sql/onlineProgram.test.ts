// @vitest-environment node
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ADMIN_TOKEN, caRol, porneste, reseteaza, type BazaTest } from './db';

let db: BazaTest;

beforeAll(async () => { db = await porneste(); }, 60_000);
afterAll(async () => { await db.close(); });
beforeEach(() => reseteaza(db));

const rest = { status: 'rest', title: '', blocks: [] };
const training = {
  status: 'training', title: 'Sesiune 1',
  blocks: [{ title: 'Alergare', text: '3 × 1 km\nPauză 90 secunde', videos: ['dQw4w9WgXcQ'] }],
};
const program = {
  version: 1, title: 'Program de test', source: 'Fixture', sourceStart: '2026-09-07',
  weeks: Array.from({ length: 12 }, (_, index) => ({
    title: `Săptămâna ${index + 1}`,
    days: [training, ...Array.from({ length: 6 }, () => rest)],
  })),
};
const empty = { revision: 0, draft: null, published: null, published_at: null };

const citeste = (token: string | null = ADMIN_TOKEN) => caRol(db, 'anon', async () => {
  const { rows } = await db.query<{ document: unknown }>(
    'select runlift.admin_read_online_program($1) as document', [token],
  );
  return rows[0].document;
});
const scrie = (revision: number | null, document: unknown, action: string | null, token: string | null = ADMIN_TOKEN) =>
  caRol(db, 'anon', async () => {
    const { rows } = await db.query<{ document: unknown }>(
      'select runlift.admin_write_online_program($1, $2, $3::jsonb, $4) as document',
      [token, revision, JSON.stringify(document), action],
    );
    return rows[0].document;
  });
const publice = () => caRol(db, 'anon', async () => {
  const { rows } = await db.query<{ program: unknown; homepage: Record<string, unknown> }>(
    'select runlift.public_online_program() as program, runlift.public_homepage() as homepage',
  );
  return rows[0];
});

describe('Program online', () => {
  it('separă ciorna de publicare, apoi retrage programul fără a șterge ciorna', async () => {
    expect(await citeste()).toEqual(empty);
    const original = await publice();
    expect(original.program).toBeNull();
    expect(original.homepage).not.toHaveProperty('online_program');

    expect(await scrie(0, program, 'draft')).toEqual({ ...empty, revision: 1, draft: program });
    expect(await publice()).toEqual(original);

    const published = await scrie(1, program, 'publish');
    expect(published).toEqual({ revision: 2, draft: program, published: program, published_at: expect.any(String) });
    expect(await publice()).toEqual({
      program,
      homepage: { ...original.homepage, online_program: true },
    });

    const revised = { ...program, title: 'Titlu nou în ciornă' };
    expect(await scrie(2, revised, 'draft')).toEqual({
      ...(published as object), revision: 3, draft: revised,
    });
    expect((await publice()).program).toEqual(program);
    expect(await scrie(3, null, 'withdraw')).toEqual({ ...empty, revision: 4, draft: revised });
    expect(await publice()).toEqual(original);
  });

  it('verifică tokenul și revizia la fiecare scriere', async () => {
    await expect(citeste(null)).rejects.toThrow('invalid_token');
    await expect(scrie(0, program, 'publish', null)).rejects.toThrow('invalid_token');
    await expect(scrie(4, program, 'draft')).rejects.toThrow('program_conflict');
    await expect(scrie(0, null, 'withdraw')).rejects.toThrow('program_conflict');
    await scrie(0, program, 'draft');
    await expect(scrie(0, program, 'publish')).rejects.toThrow('program_conflict');
    await expect(scrie(1, program, 'withdraw')).rejects.toThrow('program_invalid');
    await expect(scrie(1, program, null)).rejects.toThrow('program_invalid');
    await expect(scrie(null, program, 'publish')).rejects.toThrow('program_invalid');
    expect(await citeste()).toEqual({ ...empty, revision: 1, draft: program });
  });

  it('păstrează zilele neverificate în ciornă și refuză publicarea până sunt verificate', async () => {
    const incomplete = { ...program, weeks: [{ title: '', days: [{ ...rest, status: 'unverified' }, ...program.weeks[0].days.slice(1)] }] };
    await scrie(0, incomplete, 'draft');
    await expect(scrie(1, incomplete, 'publish')).rejects.toThrow('program_invalid');
    expect(await citeste()).toEqual({ ...empty, revision: 1, draft: incomplete });
    expect((await publice()).program).toBeNull();
  });

  it('refuză câmpuri neacceptate, date imposibile, dimensiuni incorecte și linkuri în câmpul video', async () => {
    const withDay = (day: unknown) => ({
      ...program, weeks: [{ title: '', days: [day, ...program.weeks[0].days.slice(1)] }],
    });
    for (const invalid of [
      null,
      { ...program, sourceStart: '2026-02-29' },
      { ...program, sourceStart: '0000-01-01' },
      { ...program, title: '\u00a0\t' },
      { ...program, title: 'a'.repeat(121) },
      { ...program, weeks: [{ title: '', days: [] }] },
      { ...program, privateNotes: 'draft only' },
      withDay({ ...rest, blocks: training.blocks }),
      withDay({ ...training, title: '' }),
      withDay({ ...training, blocks: [{ ...training.blocks[0], text: '\n\t' }] }),
      withDay({ ...training, blocks: [{ ...training.blocks[0], videos: ['https://youtu.be/dQw4w9WgXcQ'] }] }),
    ]) {
      await expect(scrie(0, invalid, 'draft')).rejects.toThrow('program_invalid');
    }
    expect(await citeste()).toEqual(empty);
  });

  it('refuză accesul direct la tabel, inclusiv după publicare', async () => {
    await scrie(0, program, 'publish');
    for (const role of ['anon', 'authenticated', 'service_role'] as const) {
      await caRol(db, role, async () => {
        await expect(db.query('select * from runlift.online_program')).rejects.toThrow('permission denied');
      });
    }
    expect((await publice()).program).toEqual(program);
  });
});
