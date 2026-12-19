import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { EDITION } from '../../src/shared/content/edition';
import { META, META_ANTRENAMENT, META_PER_SHELL } from '../../src/shared/content/meta';
import { formatRoDate } from '../../src/shared/content/format';

/**
 * Meta de share/SEO se injectează în shell-urile HTML la build (plugin Vite
 * `transformIndexHtml`). Testul păzește:
 *  1. că niciun eveniment nu ajunge în ea: HTML-ul rămâne live și după cursă, iar
 *     Google a arătat „19 septembrie 2026" în titlu până în decembrie;
 *  2. că shell-urile folosesc placeholder-ele, nu valori scrise de mână.
 */

// `new URL(..., import.meta.url)` e transformat de Vite în referință de asset
// (URL servit din root), deci nu poate fi citit de pe disc. Rezolvăm calea din
// calea fișierului de test.
const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const indexHtml = readFileSync(resolve(repoRoot, 'index.html'), 'utf8');

const LUNI = 'ianuarie|februarie|martie|aprilie|mai|iunie|iulie|august|septembrie|octombrie|noiembrie|decembrie';
const DATA = new RegExp(`\\b\\d{1,2} (?:${LUNI})\\b|\\b20\\d{2}\\b|\\b\\d{1,2}:\\d{2}\\b`, 'i');

describe('meta rămâne adevărată după ce trece evenimentul', () => {
  const ogSvg = readFileSync(resolve(repoRoot, 'public/og.svg'), 'utf8').replace(/<[^>]+>/g, ' ');
  const texte = Object.entries(META_PER_SHELL).flatMap(([shell, valori]) =>
    Object.entries(valori)
      .filter(([cheie]) => cheie !== '%META_URL%' && cheie !== '%META_OG_IMAGE%')
      .map(([cheie, text]) => [`${shell} ${cheie}`, text])
  );

  it('regula recunoaște titlul vechi', () => {
    expect(`Run + Lift — Hyrox Trial · ${formatRoDate(EDITION.start)}`).toMatch(DATA);
  });

  it.each([...texte, ['public/og.svg', ogSvg]])('%s nu numește data, numele sau locul ediției', (_unde, text) => {
    expect(text).not.toMatch(DATA);
    expect(text.toLowerCase()).not.toContain(EDITION.eventName.toLowerCase());
    expect(text).not.toContain(EDITION.venue.name);
  });

  it('titlul și descrierea spun cine suntem și încap în rezultatul Google', () => {
    expect(META.title).toContain(EDITION.brand);
    expect(META.title).toContain('Chișinău');
    expect(META.title.length).toBeLessThanOrEqual(60);
    expect(META.description.length).toBeLessThanOrEqual(160);
  });

  it('og:image are versiunea din EDITION (anti-cache la share)', () => {
    expect(META.ogImage).toBe(`${EDITION.urls.site}/og.png?v=${EDITION.ogImageVersion}`);
  });

  it('url-ul canonic e site-ul din EDITION', () => {
    expect(META.url).toBe(EDITION.urls.site);
  });
});

describe('index.html folosește placeholder-e (nu meta hardcodată)', () => {
  it('conține placeholder-ele de meta', () => {
    for (const ph of ['%META_TITLE%', '%META_DESCRIPTION%', '%META_OG_IMAGE%', '%META_URL%']) {
      expect(indexHtml).toContain(ph);
    }
  });

  it('nu mai conține un og:image cu versiune hardcodată', () => {
    // Placeholder-ul %META_OG_IMAGE% aduce versiunea; un `og.png?v=<număr>` scris
    // de mână ar drifta de la EDITION.
    expect(indexHtml).not.toMatch(/og\.png\?v=\d+/);
  });
});

describe('cardul paginii /antrenament', () => {
  const antrenamentHtml = readFileSync(resolve(repoRoot, 'antrenament.html'), 'utf8');

  it('shell-ul folosește aceleași placeholdere, nu valori scrise de mână', () => {
    for (const ph of ['%META_TITLE%', '%META_DESCRIPTION%', '%META_OG_IMAGE%', '%META_URL%']) {
      expect(antrenamentHtml).toContain(ph);
    }
    expect(antrenamentHtml).not.toMatch(/og\.png\?v=\d+/);
  });

  it('fiecare shell își primește propriul set de valori', () => {
    expect(Object.keys(META_PER_SHELL).sort()).toEqual(['antrenament.html', 'index.html']);
    expect(META_PER_SHELL['index.html']['%META_TITLE%']).toBe(META.title);
    expect(META_PER_SHELL['antrenament.html']['%META_TITLE%']).toBe(META_ANTRENAMENT.title);
  });

  it('url-ul canonic e chiar pagina, nu rădăcina site-ului', () => {
    expect(META_ANTRENAMENT.url).toBe(`${EDITION.urls.site}/antrenament`);
    expect(META_ANTRENAMENT.url).not.toBe(META.url);
  });
});
