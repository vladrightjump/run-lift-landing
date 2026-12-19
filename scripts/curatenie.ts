/**
 * `npm run curatenie` — ce s-a adunat în jurul codului și se poate șterge.
 *
 * Fără argumente doar raportează. Cu `-- --sterge` scoate worktree-urile și
 * ramurile LOCALE ale căror commituri sunt deja în `origin/main`. Nu atinge
 * niciodată ramurile de pe GitHub, documentele sau un worktree cu fișiere
 * care nu se pot reface.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fisiereDePastrat, planuriDeVerificat, referinteDocs } from './igiena';

const git = (...args: string[]): string =>
  execFileSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).trimEnd();
const linii = (text: string): string[] => text.split('\n').filter(Boolean);

const sterge = process.argv.includes('--sterge');
git('fetch', '--quiet', '--prune', 'origin');

// O ramură abia creată din main e și ea „merged", dar n-are încă nimic pe ea:
// vârful ei e chiar un commit din linia principală. Pe acelea le lăsăm în pace.
const liniaPrincipala = new Set(linii(git('rev-list', '--first-parent', 'origin/main')));
const integrate = new Set(
  linii(git('branch', '--merged', 'origin/main', '--format=%(refname:short) %(objectname)'))
    .map((l) => l.split(' '))
    .filter(([nume, varf]) => nume !== 'main' && !liniaPrincipala.has(varf))
    .map(([nume]) => nume)
);

// Primul e depozitul principal; acolo lucrezi, deci nu intră în discuție.
const [principal, ...worktrees] = git('worktree', 'list', '--porcelain')
  .split('\n\n')
  .map((bloc) => ({
    cale: /^worktree (.+)$/m.exec(bloc)?.[1] ?? '',
    ramura: /^branch refs\/heads\/(.+)$/m.exec(bloc)?.[1] ?? '',
    disparut: /^prunable/m.test(bloc),
  }));
const aici = git('rev-parse', '--show-toplevel');

const ocupate = new Set([principal.ramura]);
console.log(`\nWorktree-uri integrate în main${sterge ? ' (se șterg)' : ''}:`);
for (const w of worktrees) {
  if (w.cale === aici || !integrate.has(w.ramura)) {
    ocupate.add(w.ramura);
    continue;
  }
  const pastrate = w.disparut ? [] : fisiereDePastrat(git('-C', w.cale, 'status', '--porcelain', '--ignored'));
  if (pastrate.length > 0) {
    ocupate.add(w.ramura);
    console.log(`  ! ${w.cale} — păstrat, are fișiere proprii: ${pastrate.slice(0, 5).join(', ')}`);
    continue;
  }
  console.log(`  - ${w.cale} (${w.ramura})`);
  // `--force` e sigur aici: tot ce a rămas e regenerabil, verificat mai sus.
  if (sterge && !w.disparut) git('worktree', 'remove', '--force', w.cale);
}
if (sterge) git('worktree', 'prune');

const ramuri = [...integrate].filter((r) => !ocupate.has(r));
console.log(`\nRamuri locale integrate în main: ${ramuri.length}${sterge ? ' (se șterg)' : ''}`);
for (const r of ramuri) console.log(`  - ${r}`);
// `-D`, nu `-d`: `-d` compară cu ramura curentă, iar noi am verificat deja față de origin/main.
if (sterge && ramuri.length > 0) git('branch', '-D', ...ramuri);

const fisiere = linii(git('ls-files'));
const planuri = fisiere.filter((f) => f.startsWith('docs/plans/'));
const citate = new Set(
  fisiere
    .filter((f) => !f.startsWith('docs/plans/') && /\.(md|html|tsx?|mjs|sql|css|yml)$/.test(f))
    .flatMap((f) => referinteDocs(readFileSync(`${aici}/${f}`, 'utf8')))
);
console.log('\nPlanuri mai vechi de 30 de zile, necitate (șterge-le dacă s-au livrat):');
for (const p of planuriDeVerificat(planuri, citate, new Date())) console.log(`  - ${p}`);

if (!sterge) console.log('\nNimic nu s-a șters. Pentru worktree-uri și ramuri: npm run curatenie -- --sterge');
