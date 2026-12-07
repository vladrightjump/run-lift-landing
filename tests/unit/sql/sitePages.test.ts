// @vitest-environment node
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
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
const homepageImplicit = { trial_first: false, training_location: null, giveaway_visible: true };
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
  token: string | null = ADMIN_TOKEN
) =>
  caRol(db, 'anon', async () => {
    const r = await db.query<{ date: Pagina }>(
      'select runlift.admin_write_site_page($1, $2, $3, $4::jsonb, $5) as date',
      [token, pagina, revizie, JSON.stringify(blocuri), publica]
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
    expect(await citeste('waiting')).toEqual(initial);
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
      ['event', Array.from({ length: 17 }, (_, i) => banner({ id: `bloc-${i}` }))],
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
