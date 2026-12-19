// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fisiereDePastrat, planuriDeVerificat, referinteDocs } from '../../scripts/igiena';

const root = resolve(__dirname, '../..');
const PLAN = 'docs/plans/2026-01-01-ceva-plan.md';

describe('documentele citate există', () => {
  it('nicio mențiune din repo nu duce la un document șters', () => {
    const fisiere = execFileSync('git', ['ls-files'], { cwd: root, encoding: 'utf8' }).split('\n').filter(Boolean);
    const existente = new Set(fisiere);
    const rupte = fisiere
      .filter((f) => /\.(md|html|tsx?|mjs|sql|css|yml)$/.test(f) && f !== 'tests/unit/igiena.test.ts')
      .flatMap((f) =>
        referinteDocs(readFileSync(resolve(root, f), 'utf8'))
          .filter((doc) => !existente.has(doc))
          .map((doc) => `${f} → ${doc}`)
      );
    expect(rupte).toEqual([]);
  });

  it('un document șters se poate menționa dacă scrie că e în istoricul git', () => {
    expect(referinteDocs(`vezi \`${PLAN}\` (în istoricul git)`)).toEqual([]);
    expect(referinteDocs(`vezi \`${PLAN}\`, KTD3`)).toEqual([PLAN]);
  });
});

describe('planurile de verificat', () => {
  it('raportează doar planurile vechi pe care nu le citează nimic', () => {
    const nou = 'docs/plans/2026-02-20-nou-plan.md';
    const citat = 'docs/plans/2026-01-02-citat-plan.md';
    expect(planuriDeVerificat([PLAN, nou, citat], new Set([citat]), new Date('2026-03-01T00:00:00Z'))).toEqual([PLAN]);
  });
});

describe('un worktree se șterge doar dacă nu se pierde nimic', () => {
  it('ignoră ce se reface singur', () => {
    expect(fisiereDePastrat('!! node_modules/\n!! bot/node_modules/\n!! dist/\n!! tsconfig.tsbuildinfo')).toEqual([]);
  });

  it('păstrează modificările, fișierele noi și configurările locale', () => {
    expect(fisiereDePastrat(' M src/a.ts\n?? notite.md\n!! .env.local')).toEqual(['src/a.ts', 'notite.md', '.env.local']);
  });
});
