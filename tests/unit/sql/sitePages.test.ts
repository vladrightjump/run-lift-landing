// @vitest-environment node
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ADMIN_TOKEN, caRol, porneste, reseteaza, type BazaTest } from './db';

type Pagina = {
  revision: number;
  draft: unknown[] | null;
  published: unknown[] | null;
  published_at: string | null;
};

const banner = (campuri: Record<string, unknown> = {}) => ({
  id: 'invitatie',
  kind: 'banner',
  visible: true,
  eyebrow: 'Alergăm împreună',
  title: 'Următoarea cursă',
  body: 'Descoperă antrenamentele din parc.',
  label: 'Toate antrenamentele',
  href: '/antrenament?ref=site#plan',
  image: 'run',
  variant: 'split',
  tone: 'dark',
  motion: 'reveal',
  ...campuri,
});

const initial: Pagina = { revision: 0, draft: null, published: null, published_at: null };
const homepageImplicit = { trial_first: false, training_location: null, giveaway_visible: true, homepage_mode: 'community' };
let db: BazaTest;

beforeAll(async () => {
  db = await porneste();
}, 60_000);
afterAll(async () => {
  await db.close();
});
beforeEach(() => reseteaza(db));

const citeste = (pagina: string, token: string | null = ADMIN_TOKEN) =>
  caRol(db, 'anon', async () => {
    const r = await db.query<{ date: Pagina }>(
      'select runlift.admin_read_site_page($1, $2) as date',
      [token, pagina]
    );
    return r.rows[0].date;
  });

const scrie = (
  pagina: string,
  revizie: number | null,
  blocuri: unknown,
  publica: boolean | null,
  token: string | null = ADMIN_TOKEN,
  modular = true,
) =>
  caRol(db, 'anon', async () => {
    const r = await db.query<{ date: Pagina }>(
      'select runlift.admin_write_site_page($1, $2, $3, $4::jsonb, $5, $6) as date',
      [token, pagina, revizie, JSON.stringify(blocuri), publica, modular]
    );
    return r.rows[0].date;
  });

const homepage = () =>
  caRol(db, 'anon', async () => {
    const r = await db.query<{ date: Record<string, unknown> }>(
      'select runlift.public_homepage() as date'
    );
    return r.rows[0].date;
  });

describe('Antrenamente online', () => {
  it('servește doar programele publicate, separat de pagina grupului', async () => {
    const program = banner({
      kind: 'cta', title: 'Forță pentru alergători', eyebrow: '450 MDL',
      href: 'https://checkout.example.com/forta', label: 'Cumpără programul', image: null,
    });
    expect(await citeste('online')).toEqual(initial);
    await expect(citeste('online', null)).rejects.toThrow('invalid_token');
    await expect(scrie('online', 0, [{ ...program, kind: 'banner' }], false)).rejects.toThrow('page_invalid');
    await expect(scrie('online', 0, [{ ...program, href: '/intern' }], true)).rejects.toThrow('page_incomplete');

    await scrie('online', 0, [program], false);
    expect(await homepage()).toEqual(homepageImplicit);
    await scrie('online', 1, [program], true);
    expect(await homepage()).toEqual({ ...homepageImplicit, pages: { online: [program] } });

    await scrie('online', 2, [{ ...program, title: 'Editare în ciornă' }], false);
    expect(await homepage()).toEqual({ ...homepageImplicit, pages: { online: [program] } });
    await scrie('online', 3, [{ ...program, visible: false }], true);
    expect(await homepage()).toEqual({ ...homepageImplicit, pages: { online: [] } });
  });
});

describe('Pagini — ciorne și publicare', () => {
  it('separă ciorna de pagina publică și păstrează ordinea publicată la salvările ulterioare', async () => {
    const primul = banner();
    const alDoilea = banner({ id: 'actiune', kind: 'cta', image: null });
    const ascuns = banner({ id: 'ascuns', visible: false, title: 'Conținut intern' });

    expect(await citeste('event')).toEqual(initial);
    expect(await homepage()).toEqual(homepageImplicit);
    expect(await scrie('event', 0, [primul, alDoilea, ascuns], false)).toEqual({
      ...initial,
      revision: 1,
      draft: [primul, alDoilea, ascuns],
    });
    expect(await homepage()).toEqual(homepageImplicit);

    const publicat = await scrie('event', 1, [alDoilea, ascuns, primul], true);
    expect(publicat).toEqual({
      revision: 2,
      draft: [alDoilea, ascuns, primul],
      published: [alDoilea, ascuns, primul],
      published_at: expect.any(String),
    });
    expect(await homepage()).toEqual({ ...homepageImplicit, pages: { event: [alDoilea, primul] } });

    expect(await scrie('event', 2, [primul], false)).toEqual({
      ...publicat,
      revision: 3,
      draft: [primul],
    });
    expect(await homepage()).toEqual({ ...homepageImplicit, pages: { event: [alDoilea, primul] } });
    expect(await citeste('waiting')).toMatchObject({ ...initial, trial_first: false });
  });

  it('distinge o pagină goală publicată de o variantă fără publicare și păstrează câmpurile existente', async () => {
    await db.exec("insert into public.bot_config (id, location) values (1, 'Parcul Râșcanu')");
    await db.exec('insert into runlift.homepage_settings (id, trial_first, giveaway_visible) values (1, true, false)');
    expect(await scrie('launch', 0, [], true)).toMatchObject({ revision: 1, draft: [], published: [] });
    expect(await scrie('waiting', 0, [banner({ visible: false })], true)).toMatchObject({
      revision: 1,
      published: [expect.objectContaining({ visible: false })],
    });
    expect(await homepage()).toEqual({
      ...homepageImplicit,
      trial_first: true,
      training_location: 'Parcul Râșcanu',
      giveaway_visible: false,
      pages: { launch: [], waiting: [] },
    });
  });

  it('refuză reviziile învechite pentru o pagină nouă și una deja publicată', async () => {
    await expect(scrie('event', 1, [], true)).rejects.toThrow(/page_conflict/);
    const publicat = await scrie('event', 0, [banner()], true);
    await expect(scrie('event', 0, [], true)).rejects.toThrow(/page_conflict/);
    expect(await scrie('event', 1, [], false)).toEqual({ ...publicat, revision: 2, draft: [] });
    await expect(scrie('event', 1, [], true)).rejects.toThrow(/page_conflict/);
    expect(await homepage()).toEqual({ ...homepageImplicit, pages: { event: [banner()] } });
  });

  it('acceptă un text în lucru, însă cere titlu și pereche link-etichetă la publicarea blocului vizibil', async () => {
    const incomplet = banner({ title: '\u00a0\t', label: '', href: '' });
    await expect(scrie('event', 0, [incomplet], true)).rejects.toThrow(/page_incomplete/);
    const ctaIncomplet = banner({ label: '', href: '/antrenament' });
    await expect(scrie('event', 0, [ctaIncomplet], true)).rejects.toThrow(/page_incomplete/);
    await expect(scrie('event', 0, [banner({ href: '' })], true)).rejects.toThrow(/page_incomplete/);
    expect(await scrie('event', 0, [incomplet, { ...ctaIncomplet, id: 'cta' }], false)).toMatchObject({ revision: 1 });
    expect(await homepage()).toEqual(homepageImplicit);
    expect(await scrie('event', 1, [{ ...incomplet, visible: false }], true)).toMatchObject({ revision: 2 });
    expect(await homepage()).toMatchObject({ pages: { event: [] } });
  });
});

describe('Pagini — validarea datelor și accesul', () => {
  it.each([
    '//outside.example/x',
    '/%2FoUTside.example',
    '/antrenament%2fdetalii',
    '/%5Coutside.example',
    '/\\outside.example',
    'http://example.com',
    'https://site.example@outside.example',
    'https://outside.example/%0Aheader',
    'https://outside.example/a b',
    'https://outside.example/a\n',
    'javascript:alert(1)',
    'data:text/html,test',
  ])('refuză URL-ul nesigur %s și în ciornă', async (href) => {
    await expect(scrie('event', 0, [banner({ href, visible: false })], false)).rejects.toThrow(/page_invalid/);
    expect(await citeste('event')).toEqual(initial);
  });

  it('acceptă linkuri interne și absolute HTTPS cu cale, interogare și fragment', async () => {
    const publicat = [banner({ href: '/' }), banner({ id: 'extern', href: 'https://www.runlift.example/event/2026?ref=update#signup' })];
    expect(await scrie('launch', 0, publicat, true)).toMatchObject({ draft: publicat, published: publicat });
  });

  it('refuză blocuri nepermise, ID-uri repetate, secțiuni native repetate și valori nenormalizate', async () => {
    const format = { id: 'format', kind: 'format', visible: true };
    for (const [pagina, blocuri] of [
      ['event', null],
      ['event', {}],
      ['event', [null]],
      ['event', [banner(), banner()]],
      ['event', [format, { ...format, id: 'duplicat' }]],
      ['launch', [format]],
      ['event', [banner({ kind: 'html' })]],
      ['event', [banner({ id: 'cu spațiu' })]],
      ['event', [banner({ visible: 'true' })]],
      ['event', [banner({ tone: 'rainbow' })]],
      ['event', [banner({ motion: 'rotate' })]],
      ['event', [banner({ image: 'https://outside.example/x' })]],
      ['event', [banner({ body: null })]],
      ['event', [banner({ title: '🚀'.repeat(101) })]],
      ['event', [banner({ script: 'un câmp neașteptat' })]],
      ['event', Array.from({ length: 21 }, (_, i) => banner({ id: `bloc-${i}` }))],
    ] as const) {
      await expect(scrie(pagina, 0, blocuri, false)).rejects.toThrow(/page_invalid/);
    }
    const limita = banner({ title: '🚀'.repeat(100) });
    expect(await scrie('event', 0, [format, limita], true)).toMatchObject({ published: [format, limita] });
  });

  it.each(['anon', 'authenticated'])('nu permite rolului %s acces direct la tabel', async (rol) => {
    await expect(caRol(db, rol, () => db.query('select * from runlift.site_pages'))).rejects.toThrow(/permission denied/);
    await expect(caRol(db, rol, () => db.query('delete from runlift.site_pages'))).rejects.toThrow(/permission denied/);
  });

  it('cere sesiune de admin validă și identificatorul unei pagini cunoscute', async () => {
    const tokenInvalid = '22222222-2222-2222-2222-222222222222';
    await expect(citeste('event', tokenInvalid)).rejects.toThrow(/invalid_token/);
    await expect(citeste('event', null)).rejects.toThrow(/invalid_token/);
    await expect(scrie('event', 0, [], true, tokenInvalid)).rejects.toThrow(/invalid_token/);
    await expect(citeste('necunoscuta')).rejects.toThrow(/page_invalid/);
    await expect(scrie('necunoscuta', 0, [], true)).rejects.toThrow(/page_invalid/);
    await expect(scrie('event', null, [], true)).rejects.toThrow(/page_invalid/);
    await expect(scrie('event', 0, [], null)).rejects.toThrow(/page_invalid/);
    expect(await homepage()).toEqual(homepageImplicit);
  });
});

describe('Pagini — modularitate și grup', () => {
  it('publică separat Despre noi și Antrenament, cu permisiuni și tipuri pe pagină', async () => {
    const story = { id: 'poveste', kind: 'about-story', visible: true, title: 'Grupul nostru', body: 'Ne întâlnim marțea.' };
    const workout = { id: 'workout', kind: 'workout', visible: true };
    await expect(scrie('about', 0, [workout], false)).rejects.toThrow(/page_invalid/);
    await expect(scrie('about', 0, [{ ...story, title: null }], false)).rejects.toThrow(/page_invalid/);
    await expect(scrie('about', 0, [{ ...story, body: 'x'.repeat(701) }], false)).rejects.toThrow(/page_invalid/);
    await scrie('about', 0, [story], true);
    await scrie('training', 0, [workout], false);
    expect(await homepage()).toMatchObject({ pages: { about: [story] } });
    expect(await citeste('training')).toMatchObject({ draft: [workout], published: null });
    await scrie('training', 1, [workout], true);
    expect(await homepage()).toMatchObject({ pages: { about: [story], training: [workout] } });
  });

  it('schimbă homepage-ul fără să publice ciorna grupului și cere un token de admin', async () => {
    const set = (token: string | null, mode: string) => caRol(db, 'anon', () =>
      db.query('select runlift.admin_set_homepage_mode($1,$2)', [token, mode]));
    expect(await citeste('group')).toMatchObject({ homepage_mode: 'community' });
    await expect(set(null, 'race')).rejects.toThrow(/invalid_token/);
    await expect(set(ADMIN_TOKEN, 'unknown')).rejects.toThrow(/page_invalid/);
    await scrie('group', 0, [banner()], false);
    await set(ADMIN_TOKEN, 'race');
    expect(await homepage()).toEqual({ ...homepageImplicit, homepage_mode: 'race' });
    expect(await citeste('group')).toMatchObject({ homepage_mode: 'race', revision: 1, draft: [banner()], published: null });
    await set(ADMIN_TOKEN, 'community');
    expect(await homepage()).toEqual(homepageImplicit);
  });

  it('păstrează datele vechi și livrează ambele versiuni după editarea modulară', async () => {
    const oldDb = await porneste({ aplicaMigrari: false });
    try {
      // Recreate the pre-modular tables and writer in this disposable database.
      await oldDb.exec(`
        drop function runlift.admin_write_site_page(uuid,text,integer,jsonb,boolean,boolean);
        drop table runlift.site_pages;
        alter table runlift.homepage_settings drop column homepage_mode;
      `);
      await oldDb.exec(readFileSync(resolve(__dirname, '../../../supabase/sql/supabase-migration-site-pages.sql'), 'utf8'));
      const legacy = Array.from({ length: 16 }, (_, index) =>
        banner({ id: index === 0 ? 'native-1-trial' : `old-${index}` }));
      await oldDb.exec("insert into runlift.homepage_settings (id, trial_first) values (1,true)");
      await oldDb.query(
        "insert into runlift.site_pages (page, revision, draft, published, published_at) values ('waiting',3,$1::jsonb,$1::jsonb,'2026-12-01T12:00:00Z'), ('launch',2,'[]'::jsonb,null,null)",
        [JSON.stringify(legacy)]
      );
      await oldDb.exec(readFileSync(resolve(__dirname, '../../../supabase/sql/supabase-migration-group-modular-pages.sql'), 'utf8'));
      const docs = await oldDb.query<{ page: string; revision: number; draft: unknown[]; published: unknown[] | null; published_at: Date | null }>(
        'select page, revision, draft, published, published_at, legacy_draft, legacy_published from runlift.site_pages order by page'
      );
      expect(docs.rows[0]).toMatchObject({ page: 'launch', revision: 2, draft: [], published: null, legacy_draft: true });
      const waiting = docs.rows[1];
      expect(waiting).toMatchObject({ page: 'waiting', revision: 3, published_at: new Date('2026-12-01T12:00:00Z'), legacy_published: true });
      expect(waiting.published).toEqual(legacy);
      expect(waiting.draft).toEqual(waiting.published);
      const result = await oldDb.query<{ value: Record<string, unknown> }>('select runlift.public_homepage() as value');
      expect(result.rows[0].value).toMatchObject({ pages: { waiting: legacy }, legacy_pages: ['waiting'] });
    } finally {
      await oldDb.close();
    }
  }, 30_000);

  it('adaugă documentul modular separat și ține proiecția compatibilă cu frontendul anterior', async () => {
    const bucatica = banner({ image: null });
    const card = { id: 'workout', kind: 'training-card', visible: true };
    await scrie('waiting', 0, [bucatica], true, ADMIN_TOKEN, false);
    await scrie('waiting', 1, [card, bucatica], false);
    expect(await homepage()).toMatchObject({ pages: { waiting: [bucatica] }, legacy_pages: ['waiting'] });
    await expect(scrie('waiting', 2, [bucatica], true, ADMIN_TOKEN, false)).rejects.toThrow(/page_conflict/);
    await scrie('waiting', 2, [card, bucatica], true);
    expect(await homepage()).toMatchObject({ pages: { waiting: [bucatica] }, pages_v2: { waiting: [card, bucatica] } });
    expect(await homepage()).not.toHaveProperty('legacy_pages');
  });
});

it('publică încadrarea și vizibilitatea fotografiilor cu token și revizie', async () => {
  const settings = { heading: 'Noi suntem Run + Lift', intro: 'HYROX', story: '', approach: '', visit: '',
    programUrl: '/antrenament', schedule: 'Marți și joi', crops: { 'tree-lined-group-run': { x: 55, y: 68, zoom: 120 } } };
  const read = () => caRol(db, 'anon', async () =>
    (await db.query<{ value: unknown }>('select runlift.public_group_home_settings() as value')).rows[0].value);
  const save = (value: unknown, token: string | null = ADMIN_TOKEN, revision = 0) => caRol(db, 'anon', async () =>
    (await db.query<{ value: unknown }>('select runlift.admin_set_group_home_settings($1, $2, $3::jsonb) as value',
      [token, revision, JSON.stringify(value)])).rows[0].value);
  await expect(save(settings, null)).rejects.toThrow('invalid_token');
  await expect(save({ ...settings, programUrl: '//example.com' })).rejects.toThrow('group_settings_invalid');
  await expect(save({ ...settings, crops: { 'tree-lined-group-run': { x: 55, y: 68, zoom: 240 } } })).rejects.toThrow('group_settings_invalid');
  await expect(read()).resolves.toEqual({ revision: 0, settings: {} });
  await expect(save({ ...settings, hiddenPhotos: 'tree-lined-group-run' })).rejects.toThrow('group_settings_invalid');
  await expect(save({ ...settings, hiddenPhotos: ['tree-lined-group-run', 'tree-lined-group-run'] })).rejects.toThrow('group_settings_invalid');
  const hidden = { ...settings, hiddenPhotos: ['tree-lined-group-run'] };
  await expect(save(hidden)).resolves.toEqual({ revision: 1, settings: hidden });
  await expect(save({ ...settings, hiddenPhotos: [] })).rejects.toThrow('group_settings_conflict');
  await expect(read()).resolves.toEqual({ revision: 1, settings: hidden });
  await expect(save(settings, ADMIN_TOKEN, 1)).resolves.toEqual({ revision: 2, settings: hidden });
  const restored = { ...settings, hiddenPhotos: [] };
  await expect(save(restored, ADMIN_TOKEN, 2)).resolves.toEqual({ revision: 3, settings: restored });
  await expect(read()).resolves.toEqual({ revision: 3, settings: restored });
  await expect(caRol(db, 'anon', () => db.query('select * from runlift.group_home_settings'))).rejects.toThrow('permission denied');
});
