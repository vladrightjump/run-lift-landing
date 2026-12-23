import { describe, it, expect, vi } from 'vitest';

/**
 * Locul cursei e altul decât al antrenamentelor, orice ar spune instantaneul:
 * ediția 8 se ține chiar pe terenul de antrenament, iar cu două locuri egale
 * testele de mai jos n-ar mai deosebi nimic.
 */
vi.mock('./edition', async (original) => {
  const { EDITION } = await original<typeof import('./edition')>();
  return {
    EDITION: {
      ...EDITION,
      venue: { name: 'Stadionul „Dinamo”', city: 'Chișinău', mapQuery: '47.0264549,28.8185762', zoom: 16 },
    },
  };
});

import { EDITION } from './edition';
import {
  deriveEventStrings,
  TRAINING_WHERE,
  TRAINING_MAP_EMBED_SRC,
  TRAINING_MAP_DIRECTIONS_URL,
  trainingPlace,
} from './format';
import { SNAPSHOT_CONFIG } from './eventConfig';

const { EVENT_WHERE, EVENT_META, HERO_KICKER, MAP_EMBED_SRC, MAP_DIRECTIONS_URL } =
  deriveEventStrings(SNAPSHOT_CONFIG);
import { buildEventIcs } from '../lib/calendar';

/**
 * Gardă anti-cuplare între cele două locuri ale proiectului.
 *
 * Cursa se mută de la o ediție la alta; antrenamentele săptămânale sunt mereu
 * pe același teren. Pe ediția 5 derivatele antrenamentului citeau din `venue`,
 * așa că schimbarea locului cursei a mutat și antrenamentele — pagina a trimis
 * oameni la Scările de Granit pentru un antrenament de marți.
 *
 * `tests/e2e/despre-noi.spec.ts` verifică DOM-ul, dar compară componenta cu aceleași
 * constante: dacă `TRAINING_*` ar fi legate din nou de `venue`, s-ar muta amândouă
 * și testul ar trece în continuare. Aici păzim derivarea însăși.
 */

describe('locația cursei și locația antrenamentelor sunt izolate', () => {
  it('sunt două locuri diferite în SSOT', () => {
    // Dacă vreodată devin egale, testele de mai jos nu mai discriminează nimic.
    expect(EDITION.training.place.mapQuery).not.toBe(EDITION.venue.mapQuery);
    expect(EDITION.training.place.name).not.toBe(EDITION.venue.name);
  });

  it('derivatele antrenamentului citesc din EDITION.training', () => {
    expect(TRAINING_WHERE).toContain(EDITION.training.place.name);
    expect(TRAINING_WHERE).toContain(EDITION.training.place.landmark);
    expect(TRAINING_MAP_EMBED_SRC).toContain(EDITION.training.place.mapQuery);
    expect(TRAINING_MAP_DIRECTIONS_URL).toContain(EDITION.training.place.mapQuery);
  });

  it('derivatele antrenamentului NU citesc din EDITION.venue', () => {
    expect(TRAINING_WHERE).not.toContain(EDITION.venue.name);
    expect(TRAINING_MAP_EMBED_SRC).not.toContain(EDITION.venue.mapQuery);
    expect(TRAINING_MAP_DIRECTIONS_URL).not.toContain(EDITION.venue.mapQuery);
  });

  it('derivatele cursei citesc din EDITION.venue', () => {
    expect(EVENT_WHERE).toContain(EDITION.venue.name);
    expect(EVENT_META).toContain(EDITION.venue.name);
    expect(HERO_KICKER).toContain(EDITION.venue.name);
    expect(MAP_EMBED_SRC).toContain(EDITION.venue.mapQuery);
    expect(MAP_DIRECTIONS_URL).toContain(EDITION.venue.mapQuery);
  });

  it('derivatele cursei NU citesc din EDITION.training', () => {
    expect(EVENT_WHERE).not.toContain(EDITION.training.place.name);
    expect(EVENT_META).not.toContain(EDITION.training.place.name);
    expect(HERO_KICKER).not.toContain(EDITION.training.place.name);
    expect(MAP_EMBED_SRC).not.toContain(EDITION.training.place.mapQuery);
    expect(MAP_DIRECTIONS_URL).not.toContain(EDITION.training.place.mapQuery);
  });

  it('ambele hărți cad pe un punct, nu pe o căutare text', () => {
    // Coordonate „lat,lng": „Parcul Râșcani" ca text cădea oriunde în parc.
    for (const p of [EDITION.venue, EDITION.training.place]) {
      expect(p.mapQuery).toMatch(/^-?\d+\.\d+,-?\d+\.\d+$/);
    }
  });

  /**
   * „name, city" al cursei era calculat în trei locuri independente
   * (`format.ts`, `meta.ts`, `lib/calendar.ts`). Fiecare copie era o șansă în
   * plus să se strecoare sursa greșită; acum derivă din `EVENT_WHERE`, iar meta
   * de share nu mai numește niciun loc (`tests/unit/meta.test.ts`).
   */
  it('fișierul .ics folosește același loc ca pagina', () => {
    // iCalendar (RFC 5545) escapează virgula, deci „a, b" devine „a\, b".
    expect(buildEventIcs(SNAPSHOT_CONFIG)).toContain(`LOCATION:${EVENT_WHERE.replace(/,/g, '\\,')}`);
  });

  it('fișierul .ics nu pomenește locul antrenamentelor', () => {
    expect(buildEventIcs(SNAPSHOT_CONFIG)).not.toContain(EDITION.training.place.name);
  });

  it('ambele hărți respectă originile permise de CSP (frame-src)', () => {
    // `vercel.json` permite doar maps.google.com și www.google.com în frame-src.
    for (const src of [MAP_EMBED_SRC, TRAINING_MAP_EMBED_SRC]) {
      expect(src.startsWith('https://maps.google.com/')).toBe(true);
    }
  });
});

describe('trainingPlace — locul antrenamentelor din setările botului', () => {
  it('fără loc de la server: exact locul din cod, cu coordonatele lui', () => {
    expect(trainingPlace(null)).toEqual({
      where: TRAINING_WHERE,
      embedSrc: TRAINING_MAP_EMBED_SRC,
      directionsUrl: TRAINING_MAP_DIRECTIONS_URL,
    });
  });

  it('cu loc de la server: textul lui, iar harta îl caută', () => {
    const p = trainingPlace('Sala Ironworks');
    expect(p.where).toBe('Sala Ironworks');
    expect(p.embedSrc.startsWith('https://maps.google.com/maps?q=Sala%20Ironworks&')).toBe(true);
    expect(p.embedSrc).toContain('output=embed');
    expect(p.directionsUrl).toBe('https://www.google.com/maps/search/?api=1&query=Sala%20Ironworks');
  });

  it('diacriticele, virgulele și & nu strică URL-ul hărții', () => {
    const p = trainingPlace('Sala „Ion Creangă", str. Mică & Co');
    const q = new URL(p.embedSrc).searchParams.get('q');
    expect(q).toBe('Sala „Ion Creangă", str. Mică & Co');
    expect(new URL(p.embedSrc).searchParams.get('output')).toBe('embed');
    expect(new URL(p.directionsUrl).searchParams.get('query')).toBe('Sala „Ion Creangă", str. Mică & Co');
  });

  it('locul de la server nu poate fi confundat cu locul cursei', () => {
    expect(trainingPlace('Sala X').embedSrc).not.toContain(EDITION.venue.mapQuery);
  });
});
