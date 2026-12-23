import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

/**
 * Tema „Panoul" a adminului (R31, R32, R36; KTD2 din planul
 * docs/plans/2026-10-06-1331-feat-redesign-admin-panoul-plan.md).
 *
 * Ce păzește: adminul are valorile LUI pentru jetoanele comune, definite o singură
 * dată pe rădăcina adminului. Fără ele, o schimbare de culoare pe landing ar vopsi și
 * backoffice-ul — sau invers, tema luminoasă ar ajunge pe pagina publică.
 *
 * Contrastul se calculează din valorile jetoanelor, nu din ochi: o pereche
 * text/suprafață sub 4.5:1 e o etichetă pe care organizatorul n-o citește în
 * soare, la antrenament.
 */

// Suprapunerea și grupul radio din kitul comun se randează în rădăcina
// adminului și îi citesc jetoanele, la fel ca modulele din `features/admin`.
const dirAdmin = resolve(__dirname, '../../src/features/admin');
const moduleAdmin = (readdirSync(dirAdmin, { recursive: true }) as string[])
  .filter((f) => f.endsWith('.module.css'))
  .map((f) => join(dirAdmin, f));
const kitAdmin = [
  resolve(__dirname, '../../src/shared/ui/Suprapunere.module.css'),
  ...['GrupRadio', 'ControlStyles', 'MeniuActiuni', 'ToastAdmin', 'Icon'].map((nume) =>
    resolve(__dirname, `../../src/shared/ui/${nume}.module.css`)
  ),
  ...moduleAdmin,
].map((f) => readFileSync(f, 'utf8'));
const admin = kitAdmin.join('\n');

const cssRadacina = readFileSync(join(dirAdmin, 'components/RadacinaAdmin.module.css'), 'utf8');
const blocTema = /:global\(html\.admin-pagina\) body,\s*\.admin-app\s*\{([^}]*)\}/.exec(cssRadacina)?.[1] ?? '';
const jetoane = new Map<string, string[]>();
for (const m of blocTema.matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/g)) {
  jetoane.set(m[1], [...(jetoane.get(m[1]) ?? []), m[2].trim()]);
}
const comune = readFileSync(resolve(__dirname, '../../src/shared/styles/tokens.css'), 'utf8');
const publice = new Map([...comune.matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
/** Valoarea din admin, urmată până la capăt când un jeton trimite la altul. */
const val = (nume: string): string => {
  const valoare = jetoane.get(nume)?.[0] ?? publice.get(nume) ?? '';
  const trimite = /^var\((--[a-z0-9-]+)\)$/.exec(valoare)?.[1];
  return trimite ? val(trimite) : valoare;
};

const lum = (hex: string): number => {
  const h = hex.replace('#', '');
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  const f = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};
const contrast = (a: string, b: string): number => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

describe('tema Panoul a adminului', () => {
  it('are un bloc de jetoane pe rădăcina adminului', () => {
    expect(blocTema).not.toBe('');
    expect(jetoane.size).toBeGreaterThan(20);
  });

  it('definește fiecare jeton o singură dată', () => {
    const duble = [...jetoane].filter(([, v]) => v.length > 1).map(([k]) => k);
    expect(duble).toEqual([]);
  });

  it('fiecare jeton folosit în regulile adminului e definit', () => {
    const folosite = new Set([...admin.matchAll(/var\((--(?:color|shadow|radius|space|dur|ease|control|font)[a-z0-9-]*)/g)].map((m) => m[1]));
    const lipsa = [...folosite].filter((j) => !jetoane.has(j) && !publice.has(j));
    expect(lipsa).toEqual([]);
  });

  it.each([
    ['--color-text', '--color-bg'],
    ['--color-text', '--color-surface'],
    ['--color-muted', '--color-surface'],
    ['--color-muted', '--color-bg'],
    ['--color-muted-soft', '--color-surface'],
    ['--color-muted-soft', '--color-bg'],
    ['--color-muted-soft', '--color-surface-hover'],
    ['--color-on-accent', '--color-accent'],
    ['--color-accent-text', '--color-surface'],
    ['--color-accent-text', '--color-accent-soft'],
    ['--color-danger', '--color-surface'],
    ['--color-danger', '--color-danger-soft'],
    ['--color-warn', '--color-warn-soft'],
    ['--color-on-ink', '--color-ink'],
  ])('textul %s pe %s are contrast de cel puțin 4.5:1', (text, fundal) => {
    expect(contrast(val(text), val(fundal))).toBeGreaterThanOrEqual(4.5);
  });

  it.each([
    ['--color-graph', '--color-surface'],
    ['--color-graph-2', '--color-surface'],
    ['--color-graph-warn', '--color-surface'],
    ['--color-border-control', '--color-surface'],
    ['--color-border-control', '--color-bg'],
    ['--color-focus', '--color-surface'],
  ])('controlul sau graficul %s pe %s are contrast de cel puțin 3:1', (c, fundal) => {
    expect(contrast(val(c), val(fundal))).toBeGreaterThanOrEqual(3);
  });

  it('blocurile site-ului își păstrează tema publică în previzualizările din admin', () => {
    const bloc = [...comune.matchAll(/:root, \[data-tema='public'\] \{([^}]*)\}/g)].map((m) => m[1]).join('\n');
    const dinAdmin = [...jetoane.keys()].filter((nume) => publice.has(nume) && !nume.startsWith('--font-'));
    expect(dinAdmin.filter((nume) => !bloc.includes(`${nume}:`))).toEqual([]);
    for (const f of ['shared/ui/EditorialPageBlock', 'shared/ui/OnlineTrainingSection', 'features/antrenament/components/CardSaptamana']) {
      expect(readFileSync(resolve(__dirname, `../../src/${f}.tsx`), 'utf8'), f).toContain('data-tema="public"');
    }
  });

  it('are durate de mișcare și anulează mișcarea când sistemul o cere', () => {
    expect(val('--dur')).toMatch(/ms$/);
    expect(admin).toMatch(/@media \(prefers-reduced-motion: reduce\)\s*\{\s*\.admin-app \*/);
  });
});
