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
/** Tema adminului: aceleași nume `--color-*`, cu valorile lui. */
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

const TREPTE = [...jetoane.matchAll(/--space-(\d+):/g)].map((m) => Number(m[1]));
const lungimi = (valoare: string) => [...valoare.matchAll(/(?<![\w.-])(\d*\.?\d+)(px|rem)\b/g)].map((m) => ({ text: m[0], px: inPx(m[1], m[2]) }));
const declaratii = (css: string, proprietate: string) =>
  [...css.matchAll(new RegExp(`(?<![\\w-])(?:${proprietate})\\s*:\\s*([^;}]+)`, 'g'))].map((m) => m[1].trim());

/** Spațiile de până la 32px și cele egale cu o treaptă. Libere: linia de 1px și corecturile optice negative. */
export const spatiiFaraJeton = (css: string, trepte: number[]): string[] =>
  declaratii(css, '(?:scroll-)?(?:padding|margin)(?:-[a-z]+)*|(?:row-|column-)?gap')
    .flatMap(lungimi).filter(({ px }) => px > 1 && (px <= 32 || trepte.includes(px))).map(({ text }) => text);

/** Colțurile de la 3px în sus. O dungă subțire poate avea 2px, un cerc are 50%. */
export const colturiFaraJeton = (css: string): string[] =>
  declaratii(css, 'border(?:-[a-z]+)*-radius').flatMap(lungimi).filter(({ px }) => px > 2).map(({ text }) => text);

/** Răspunsul la un gest ține de treptele `--dur-*`. O animație mai lungă, unică, își scrie durata. */
export const tranzitiiFaraJeton = (css: string): string[] =>
  declaratii(css, 'transition(?:-duration)?').flatMap((v) => [...v.matchAll(/(?<![\w.])(\d*\.?\d+)(ms|s)\b/g)])
    .filter((m) => { const ms = Number(m[1]) * (m[2] === 's' ? 1000 : 1); return ms > 1 && ms < 400; }).map((m) => m[0]);

/** Umbrele care ridică o cutie. Libere: inelele și liniile `inset`, care desenează un contur. */
export const umbreFaraJeton = (css: string): string[] =>
  declaratii(css, 'box-shadow').flatMap((v) => v.split(/,(?![^(]*\))/)).map((v) => v.trim())
    .filter((v) => !/^(?:none|inherit|inset\b.*|var\(.*\)|0 0 0 .*)$/.test(v));

const PRAGURI = [480, 640, 760, 900, 1100];
/** Pragurile din listă, și perechile lor (`min-width: 761px`, `max-width: 899px`). */
export const praguriNoi = (css: string): string[] =>
  [...css.matchAll(/@(?:media|container)[^{]*/g)].flatMap((m) => lungimi(m[0]))
    .filter(({ px }) => !PRAGURI.some((p) => px === p || px === p - 1 || px === p + 1)).map(({ text }) => text);

/** Culorile opace scrise de mână. Cele transparente sunt voaluri peste o fotografie sau peste o culoare din temă. */
export const culoriOpace = (css: string): string[] =>
  (css.match(/#(?:[0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b/g) ?? []).filter((c) => !/^#(?:000|fff)$/i.test(c)).map((c) => c.toLowerCase());

const abateri = (cauta: (css: string) => string[], fara: string[]): Record<string, string[]> =>
  Object.fromEntries(
    [...stiluri].filter(([f]) => !fara.includes(f)).map(([f, css]) => [f, cauta(css)] as const).filter(([, g]) => g.length)
  );

/** O strălucire, o scenă de film și trei umbre orientate după locul lor. */
const UMBRE_UNICE = {
  'features/admin/components/InvelisEditare.module.css': ['0 -10px 28px rgba(40, 44, 20, 0.14)'],
  'features/admin/zones/site/AdminPagesTab.module.css': ['0 1px 3px rgb(0 0 0 / .12)'],
  'features/antrenament/components/OnlineProgramReader.module.css': ['0 14px 55px #0008'],
  'features/landing/components/TopBar.module.css': ['0 10px 30px rgba(0,0,0,0.5)'],
  'features/reels/components/ReelsRail.module.css': ['0 24px 48px -12px rgba(10, 14, 8, 0.7)'],
  'shared/ui/CadruScurt.module.css': ['0 0 24px 4px rgba(201,242,75,0.22)'],
};

/** Lățimea la care un conținut anume nu mai încape; cele sub 420px sunt telefoanele foarte înguste. */
const PRAGURI_UNICE = {
  'features/admin/zones/antrenamente/AdminAntrenamentTab.module.css': ['1210px'],
  'features/admin/zones/antrenamente/EcranConturi.module.css': ['340px', '340px'],
  'features/antrenament/components/OnlineProgramReader.module.css': ['400px'],
  'features/giveaway/pages/GiveawayPage.module.css': ['860px'],
  'features/landing/components/CommunityHome.module.css': ['960px'],
  'features/landing/components/Landing.module.css': ['360px'],
  'features/landing/components/TopBar.module.css': ['360px', '515px'],
  'shared/ui/EditorialPageBlock.module.css': ['410px'],
  'shared/ui/OnlineTrainingSection.module.css': ['560px'],
};

/**
 * `AdminPagesTab`, `GroupHomeEditor` și `ScenaGiveaway` desenează site-ul public în
 * miniatură, pe tema luminoasă a adminului. Celelalte au o nuanță proprie, folosită o dată.
 */
const CULORI_UNICE = {
  'features/admin/zones/site/AdminPagesTab.module.css': [
    '#151811', '#1c2017', '#1c2215', '#21251c', '#272b22', '#333b2b', '#3a4431', '#434b37', '#555d49',
    '#9aab80', '#a6ae98', '#aaaf9d', '#bac2af', '#c7cbbc', '#eeefe6', '#f1efe6',
  ],
  'features/admin/zones/site/GroupHomeEditor.module.css': ['#121410'],
  'features/admin/zones/site/ScenaGiveaway.module.css': [
    '#171a12', '#171a15', '#21271a', '#252f1b', '#333a2a', '#353930', '#495536', '#69705e', '#69774c',
    '#b6bab0', '#f4f4ed', '#ffb9aa',
  ],
  'features/admin/zones/statistici/Grafice.module.css': ['#a3c24a'],
  'features/antrenament/components/OnlineProgramReader.module.css': [
    '#151811', '#21271b', '#444b38', '#c4c8b8', '#d4ff3f', '#f2f2e8',
  ],
  // Fazele somnului și treptele efortului: culori de date, folosite numai în graficele tabului.
  'features/sanatate/components/TabSanatate.module.css': ['#6f872b', '#98b73a', '#a3a898', '#a5c740', '#b4db3c', '#e6ff9a'],
  'features/trial/components/TrialTraining.module.css': ['#c7e78e', '#d6efa9', '#e5ffb9'],
  'shared/ui/AccessLayout.module.css': ['#22251e', '#42473b'],
  'shared/ui/EditorialPageBlock.module.css': ['#354410', '#4a5a22'],
  'shared/ui/OnlineTrainingSection.module.css': ['#141610', '#222719', '#d2d6c7', '#e3ff79'],
  'shared/ui/ToastAdmin.module.css': ['#ff8f80'],
};

describe('stilurile folosesc jetoanele comune', () => {
  it('mărimile de text vin din scara `--fs-*`', () => {
    expect(scara.length).toBeGreaterThan(0);
    expect(abateri((css) => marimiInAfaraScarii(css, scara), [JETOANE]), 'Alege o treaptă `--fs-*` din tokens.css').toEqual({});
  });

  it('spațierea vine din `--space-*`', () => {
    expect(abateri((css) => spatiiFaraJeton(css, TREPTE), [JETOANE])).toEqual({
      // Marginea dintre buton și capătul comutatorului: 36 × 22px cu un buton de 16px.
      'features/admin/zones/antrenamente/EcranConturi.module.css': ['3px'],
    });
  });

  it('colțurile vin din `--radius-*`', () => {
    expect(abateri(colturiFaraJeton, [JETOANE])).toEqual({});
  });

  it('tranzițiile scurte vin din `--dur-*`', () => {
    expect(abateri(tranzitiiFaraJeton, [JETOANE])).toEqual({});
  });

  /**
   * Excepțiile de mai jos sunt cele rămase la încheierea migrării. Lista se scurtează;
   * o valoare nouă se ia din jetoane sau devine jeton.
   */
  it('umbrele vin din `--shadow-*`, în afara celor unice', () => {
    expect(abateri(umbreFaraJeton, [JETOANE, TEMA_ADMIN])).toEqual(UMBRE_UNICE);
  });

  it('ecranele se schimbă la aceleași praguri, în afara celor cerute de un conținut anume', () => {
    expect(abateri(praguriNoi, [])).toEqual(PRAGURI_UNICE);
  });

  it('o culoare opacă nouă devine întâi jeton', () => {
    expect(abateri((css) => [...new Set(culoriOpace(css))].sort(), [JETOANE, TEMA_ADMIN])).toEqual(CULORI_UNICE);
  });

  /**
   * Adminul are paleta lui și nu citește jetoanele publice (`temaAdmin.test.ts`), deci
   * previzualizările site-ului din admin scriu culorile publice ca valori.
   */
  it('o culoare care are jeton nu se scrie de mână', () => {
    const paleta = (css: string) =>
      new Set([...css.matchAll(/--color-[\w-]+:\s*(#[0-9a-fA-F]{3,8})\b/g)].map((m) => m[1].toLowerCase()));
    const publica = paleta(jetoane);
    const admin = paleta(stiluri.get(TEMA_ADMIN)!);
    expect(publica.size).toBeGreaterThan(0);
    expect(admin.size).toBeGreaterThan(0);
    const gasite = [...stiluri]
      .filter(([f]) => f !== JETOANE && f !== TEMA_ADMIN)
      .map(([f, css]) => [f, culoriCuJeton(css, f.startsWith('features/admin/') ? admin : publica)] as const)
      .filter(([, g]) => g.length);
    expect(Object.fromEntries(gasite), 'Folosește jetonul `--color-*`').toEqual({});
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

/**
 * Un nume, două teme: `tokens.css` are valorile publice, tema adminului pe ale lui. O
 * componentă comună arată corect în ambele doar dacă fiecare nume are ambele valori.
 */
describe('numele comune și temele lor', () => {
  const declarate = (css: string) => new Map([...css.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
  const publice = declarate(jetoane);
  const admin = declarate(stiluri.get(TEMA_ADMIN)!);
  const cerute = (css: string) => [...css.matchAll(/var\(\s*(--[\w-]+)/g)].map((m) => m[1]);
  /** Nuanțe fără pereche în tema luminoasă. Niciun stil al adminului nu le cere. */
  const DOAR_PUBLICE = ['--color-bg-deep', '--color-text-bright', '--color-accent-dim'];

  it('numele vechi nu se întorc', () => {
    expect(abateri((css) => css.match(/--(?:e3|pa)-[\w-]+/g) ?? [], [])).toEqual({});
  });

  it('fiecare culoare și umbră publică are valoarea ei în admin', () => {
    const fara = [...publice.keys()].filter((nume) => /^--(color|shadow)-/.test(nume) && !admin.has(nume));
    expect(fara).toEqual(DOAR_PUBLICE);
    const inAdmin = abateri((css) => cerute(css).filter((nume) => DOAR_PUBLICE.includes(nume)), [JETOANE]);
    expect(Object.keys(inAdmin).filter((f) => f.startsWith('features/admin/'))).toEqual([]);
  });

  it('un nume definit doar în admin nu e cerut de paginile publice', () => {
    const doarAdmin = new Set([...admin.keys()].filter((nume) => !publice.has(nume)));
    const gasite = abateri((css) => cerute(css).filter((nume) => doarAdmin.has(nume)), [JETOANE, TEMA_ADMIN]);
    expect(Object.keys(gasite).filter((f) => f.startsWith('features/') && !f.startsWith('features/admin/'))).toEqual([]);
  });

  /** Pe `<body>`, ferestrele puse direct în el primesc tema; pe `<html>` ar rămâne și după ieșirea din admin. */
  it('tema adminului nu ajunge pe `<html>`', () => {
    const selector = /([^{}]+)\{[^{}]*--color-bg:/.exec(stiluri.get(TEMA_ADMIN)!)![1].trim();
    expect(selector).toBe(':global(html.admin-pagina) body, .admin-app');
  });
});

describe('garda însăși', () => {
  it('prinde spațiul scris de mână, dar lasă linia de 1px, corectura negativă și spațiile mari', () => {
    expect(spatiiFaraJeton('.a { padding: 0 18px; margin: 1.5rem auto; gap: 48px; }', [48])).toEqual(['18px', '1.5rem', '48px']);
    expect(spatiiFaraJeton('.a { padding: var(--space-8) 1px; margin-top: -6px; gap: 72px; padding-left: 0; }', [48])).toEqual([]);
  });

  it('prinde colțul, tranziția, umbra, pragul și culoarea', () => {
    expect(colturiFaraJeton('.a { border-radius: 8px; } .b { border-top-left-radius: 50%; border-radius: 2px; }')).toEqual(['8px']);
    expect(tranzitiiFaraJeton('.a { transition: color .2s ease, opacity 700ms; } .b { transition: color var(--dur); }')).toEqual(['.2s']);
    expect(umbreFaraJeton('.a { box-shadow: 0 0 0 3px red, 0 4px 9px rgba(0,0,0,.5); } .b { box-shadow: var(--shadow-raised); }')).toEqual(['0 4px 9px rgba(0,0,0,.5)']);
    expect(praguriNoi('@media (max-width: 700px) {} @media (min-width: 761px) {}')).toEqual(['700px']);
    expect(culoriOpace('.a { color: #ABCDEF; background: #c9f24b14; mask: linear-gradient(#000, transparent); }')).toEqual(['#abcdef']);
  });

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
