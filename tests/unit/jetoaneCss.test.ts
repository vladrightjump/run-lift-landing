import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * Stilurile aleg din jetoanele comune (`src/shared/styles/tokens.css`).
 *
 * De ce există: fiecare ecran își scria mărimile de text ca numere, iar repo-ul ajunsese
 * la 110 valori, cu 12px, 12.5px și .78rem una lângă alta. Nimic nu arăta greșit luat
 * separat, deci nimic nu oprea a 111-a.
 */

const src = resolve(__dirname, '../../src');
const JETOANE = 'shared/styles/tokens.css';
/** Tema adminului: definește paleta `--pa-*`, singura pe care o folosesc ecranele lui. */
const TEMA_ADMIN = 'features/admin/components/RadacinaAdmin.module.css';

const faraComentarii = (text: string): string => text.replace(/\/\*[\s\S]*?\*\//g, '');
const fisiere = (readdirSync(src, { recursive: true }) as string[]).map((f) => f.replaceAll('\\', '/'));
const stiluri = new Map(
  fisiere.filter((f) => f.endsWith('.css')).map((f) => [f, faraComentarii(readFileSync(resolve(src, f), 'utf8'))])
);
const jetoane = stiluri.get(JETOANE)!;

const inPx = (numar: string, unitate: string): number => Number(numar) * (unitate === 'rem' ? 16 : 1);
const scara = [...jetoane.matchAll(/--fs-[\w-]+:\s*([\d.]+)(rem)/g)].map((m) => inPx(m[1], m[2]));

/**
 * Mărimile fixe care ar fi trebuit luate din scară: orice text sub 24px și orice titlu
 * care are deja treapta lui. Titlurile mari, unice, și cele fluide (`clamp`) rămân.
 */
export const marimiInAfaraScarii = (css: string, trepte: number[]): string[] =>
  [...css.matchAll(/(?<![\w-])(?:font-size\s*:\s*|font\s*:\s*(?:\w+\s+)*)(\d*\.?\d+)(px|rem)/g)]
    .filter((m) => inPx(m[1], m[2]) < 24 || trepte.includes(inPx(m[1], m[2])))
    .map((m) => m[0]);

/** Culorile scrise de mână care au deja un jeton. */
export const culoriCuJeton = (css: string, paleta: Set<string>): string[] =>
  (css.match(/#[0-9a-fA-F]{3,8}\b/g) ?? []).filter((c) => paleta.has(c.toLowerCase()));

const abateri = (cauta: (css: string) => string[], fara: string[]): Record<string, string[]> =>
  Object.fromEntries(
    [...stiluri].filter(([f]) => !fara.includes(f)).map(([f, css]) => [f, cauta(css)] as const).filter(([, g]) => g.length)
  );

describe('stilurile folosesc jetoanele comune', () => {
  it('mărimile de text vin din scara `--fs-*`', () => {
    expect(scara.length).toBeGreaterThan(0);
    expect(abateri((css) => marimiInAfaraScarii(css, scara), [JETOANE]), 'Alege o treaptă `--fs-*` din tokens.css').toEqual({});
  });

  /**
   * Adminul are paleta lui și nu citește jetoanele publice (`temaAdmin.test.ts`), deci
   * previzualizările site-ului din admin scriu culorile publice ca valori.
   */
  it('o culoare care are jeton nu se scrie de mână', () => {
    const paleta = (css: string, prefix: string) =>
      new Set([...css.matchAll(new RegExp(`--${prefix}-[\\w-]+:\\s*(#[0-9a-fA-F]{3,8})\\b`, 'g'))].map((m) => m[1].toLowerCase()));
    const publica = paleta(jetoane, 'e3');
    const admin = paleta(stiluri.get(TEMA_ADMIN)!, 'pa');
    expect(publica.size).toBeGreaterThan(0);
    expect(admin.size).toBeGreaterThan(0);
    const gasite = [...stiluri]
      .filter(([f]) => f !== JETOANE && f !== TEMA_ADMIN)
      .map(([f, css]) => [f, culoriCuJeton(css, f.startsWith('features/admin/') ? admin : publica)] as const)
      .filter(([, g]) => g.length);
    expect(Object.fromEntries(gasite), 'Folosește jetonul `--e3-*` sau, în admin, `--pa-*`').toEqual({});
  });

  /** `var(--admin-border, #ddd)` a trăit în două module fără ca variabila să existe vreodată. */
  it('fiecare variabilă cerută e definită undeva', () => {
    const sursa = fisiere.filter((f) => /\.tsx?$/.test(f)).map((f) => readFileSync(resolve(src, f), 'utf8')).join('\n');
    const definite = new Set([...stiluri.values()].flatMap((css) => [...css.matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1])));
    const lipsa = abateri(
      (css) => [...css.matchAll(/var\(\s*(--[\w-]+)/g)].map((m) => m[1]).filter((v) => !definite.has(v) && !sursa.includes(v)),
      []
    );
    expect(lipsa, 'Variabilă CSS folosită, dar nedefinită').toEqual({});
  });
});

describe('garda însăși', () => {
  it('prinde mărimile fixe, și în `font`, dar lasă titlurile fluide', () => {
    expect(marimiInAfaraScarii('.a { font-size: 13.5px; }', [])).toHaveLength(1);
    expect(marimiInAfaraScarii('.a { font:700 .96rem Archivo; }', [])).toHaveLength(1);
    expect(marimiInAfaraScarii('.a { font-size: 28px; }', [28])).toHaveLength(1);
    expect(marimiInAfaraScarii('.a { font-size: 44px; } .b { font-size: clamp(15px, 2vw, 20px); }', [28])).toEqual([]);
    expect(marimiInAfaraScarii('.a { font-size: var(--fs-md); }', [])).toEqual([]);
  });

  it('prinde o culoare cu jeton, indiferent de majuscule', () => {
    const paleta = new Set(['#c9f24b']);
    expect(culoriCuJeton('.a { color: #C9F24B; }', paleta)).toEqual(['#C9F24B']);
    expect(culoriCuJeton('.a { color: #c9f24b20; }', paleta)).toEqual([]);
  });
});
