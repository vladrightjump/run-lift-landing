import { createHash, randomUUID } from 'node:crypto';
import { existsSync, linkSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Route } from '@playwright/test';

const folder = resolve(import.meta.dirname, '../../.capturi/fonturi');

/**
 * Foaia de stil Google Fonts, aceeași pentru toate capturile unei rulări.
 *
 * Cam la una din douăzeci de cereri, Google trimite alt fișier Archivo, cu alt
 * antialiasing, deci pagini neschimbate ies diferite. Prima foaie primită e
 * păstrată pe disc, iar `scripts/capturi.ts` golește folderul la fiecare pornire.
 */
export async function foaieFonturi(ruta: Route) {
  const fisier = resolve(folder, `${createHash('sha256').update(ruta.request().url()).digest('hex').slice(0, 12)}.css`);
  if (!existsSync(fisier)) {
    const raspuns = await ruta.fetch();
    if (!raspuns.ok()) return ruta.abort();
    mkdirSync(folder, { recursive: true });
    // Testele rulează în paralel: `link` reușește o singură dată și nu lasă un fișier scris pe jumătate.
    const temporar = `${fisier}.${randomUUID()}`;
    writeFileSync(temporar, await raspuns.text());
    try {
      linkSync(temporar, fisier);
    } catch (eroare) {
      if ((eroare as NodeJS.ErrnoException).code !== 'EEXIST') throw eroare;
    } finally {
      rmSync(temporar);
    }
  }
  return ruta.fulfill({ contentType: 'text/css; charset=utf-8', headers: { 'access-control-allow-origin': '*' }, body: readFileSync(fisier, 'utf8') });
}
