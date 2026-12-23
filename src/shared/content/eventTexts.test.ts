import { describe, expect, it } from 'vitest';
import { SNAPSHOT_CONFIG, parseEventConfig } from './eventConfig';
import { DEFAULT_TEXTS, parseTexts } from './eventTexts';

describe('textele din documentul ediției', () => {
  it('un document publicat înainte de ele arată exact textele implicite', () => {
    const { texts: _, ...vechi } = SNAPSHOT_CONFIG;
    expect(parseEventConfig(vechi)?.texts).toEqual(DEFAULT_TEXTS);
  });

  it('un text nou ajunge pe pagină, iar cele necompletate rămân cele implicite', () => {
    const texts = parseTexts({ heroTitle: 'Alergare de iarnă', steps: [{ name: 'START', details: ['Un detaliu'] }] });
    expect(texts.heroTitle).toBe('Alergare de iarnă');
    expect(texts.steps[0]).toEqual({ ...DEFAULT_TEXTS.steps[0], name: 'START', details: ['Un detaliu'] });
    expect(texts.steps.slice(1)).toEqual(DEFAULT_TEXTS.steps.slice(1));
    expect(texts.summary).toEqual(DEFAULT_TEXTS.summary);
  });

  it('un text gol sau de alt tip nu lasă pagina fără el', () => {
    expect(parseTexts({
      heroTitle: '   ', heroDescription: 3, formatIntro: null, summary: ['', ' '],
      steps: [{ name: '', intro: ' ', details: [] }, 'nimic'],
    })).toEqual(DEFAULT_TEXTS);
  });

  it('rândurile goale dintr-o listă nu devin puncte goale', () => {
    expect(parseTexts({ summary: ['Primul', '', ' Al doilea '] }).summary).toEqual(['Primul', 'Al doilea']);
  });

  it('schimbarea unei copii nu atinge valorile implicite', () => {
    parseTexts(undefined).summary.push('adăugat');
    expect(parseTexts(undefined)).toEqual(DEFAULT_TEXTS);
    expect(DEFAULT_TEXTS.summary).not.toContain('adăugat');
  });
});
