import { describe, expect, it } from 'vitest';
import { server } from '../../../tests/support/vitest.setup';
import { rpcResponse } from '../../../tests/support/responses';
import { publicHomepage } from '../../../tests/support/builders/public';
import { newEditorialBlock } from '../content/sitePages';
import {
  HOMEPAGE_IMPLICIT,
  loadPublicHomepage,
  parseHomepage,
} from './homepagePublic';

/**
 * Ce citește site-ul din `public_homepage()`. Orice răspuns ciudat cade pe
 * implicit (antrenamentul primul, locul din cod), fiindcă ordinea și locul sunt
 * decor: o eroare aici nu are voie să strice homepage-ul sau `/despre-noi`.
 */

describe('parseHomepage', () => {
  it('citește ordinea, locul și vizibilitatea linkului', () => {
    expect(parseHomepage({ trial_first: true, training_location: 'Sala Ironworks', giveaway_visible: true })).toEqual({
      trialFirst: true,
      trainingLocation: 'Sala Ironworks',
      giveawayVisible: true,
    });
  });

  it('taie spațiile din jurul locului', () => {
    expect(parseHomepage({ trial_first: false, training_location: '  Parcul X  ' }).trainingLocation).toBe(
      'Parcul X'
    );
  });

  it('loc gol, lipsă sau de alt tip: fără loc', () => {
    for (const loc of ['', '   ', null, undefined, 42]) {
      expect(parseHomepage({ trial_first: false, training_location: loc }).trainingLocation).toBeNull();
    }
  });

  it('loc mai lung decât permite botul (120): fără loc', () => {
    expect(parseHomepage({ trial_first: false, training_location: 'x'.repeat(121) }).trainingLocation).toBeNull();
  });

  it('ordinea trebuie să fie exact `true` ca proba să urce', () => {
    expect(parseHomepage({ trial_first: 'true' }).trialFirst).toBe(false);
    expect(parseHomepage({ trial_first: 1 }).trialFirst).toBe(false);
  });

  it('o setare de giveaway absentă sau de alt tip păstrează linkul ascuns', () => {
    expect(parseHomepage({}).giveawayVisible).toBe(false);
    expect(parseHomepage({ giveaway_visible: 'true' }).giveawayVisible).toBe(false);
  });

  it('răspuns care nu e obiect: implicitul', () => {
    for (const r of [null, undefined, 'x', [], 3]) expect(parseHomepage(r)).toEqual(HOMEPAGE_IMPLICIT);
  });

  it('păstrează o compoziție goală publicată și respinge paginile cu blocuri incompatibile', () => {
    const banner = { ...newEditorialBlock('banner', '00000000-0000-4000-8000-000000000001'), title: 'Invitație în parc' };
    const locatie = { kind: 'venue', id: 'locatie', visible: true };

    expect(parseHomepage({ pages: {
      event: [], launch: [locatie], waiting: [banner], other: [banner],
    } }).pages).toEqual({ event: [], waiting: [banner] });
    expect(parseHomepage({ pages: { launch: [locatie] } })).toEqual(HOMEPAGE_IMPLICIT);
    expect(parseHomepage({ pages: { waiting: [{ ...banner, title: ' ' }] } })).toEqual(HOMEPAGE_IMPLICIT);
    expect(parseHomepage({ pages: [] })).toEqual(HOMEPAGE_IMPLICIT);
  });

  it('păstrează ordinea paginilor vechi și preferă compoziția modulară publicată', () => {
    const banner = { ...newEditorialBlock('copy', 'native-1-trial'), title: 'Ne vedem în parc' };
    const legacy = parseHomepage({ trial_first: true, pages: { waiting: [banner] }, legacy_pages: ['waiting'] });
    expect(legacy.pages?.waiting?.map(({ kind, id }) => [kind, id])).toEqual([
      ['trial', 'native-2-trial'], ['training-card', 'native-2-training-card'], ['copy', banner.id],
    ]);
    expect(legacy.waitingOrderManaged).toBeUndefined();
    const modular = parseHomepage({ pages: { waiting: [banner] }, pages_v2: { waiting: [] } });
    expect(modular.pages?.waiting).toEqual([]);
    expect(modular.waitingOrderManaged).toBe(true);
  });
});

describe('loadPublicHomepage', () => {
  it('cheamă public_homepage și întoarce forma citită', async () => {
    const requests: Request[] = [];
    server.use(rpcResponse('public_homepage', publicHomepage({ trial_first: true, training_location: 'Sala X' }), {
      onRequest: (request) => { requests.push(request); },
    }));
    await expect(loadPublicHomepage()).resolves.toEqual({ trialFirst: true, trainingLocation: 'Sala X', giveawayVisible: false });
    expect(requests[0].url).toMatch(/\/rest\/v1\/rpc\/public_homepage$/);
  });
});
