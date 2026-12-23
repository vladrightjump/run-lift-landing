/**
 * `npm run capturi` — compară, pixel cu pixel, toate paginile de pe ramura ta cu cele din main.
 *
 * Construiește versiunea de plecare (punctul în care ramura s-a desprins din
 * `origin/main`, sau commitul dat ca argument), o fotografiază, apoi
 * fotografiază codul curent, inclusiv ce nu e comis. Raportul cu diferențele e
 * în `.capturi/raport/index.html`. Totul stă în `.capturi/`, care nu se comite.
 *
 *   npm run capturi                    # față de origin/main
 *   npm run capturi -- HEAD            # doar modificările necomise
 *   npm run capturi -- HEAD -g inscriere   # restul merge la Playwright
 *
 * Baza de date nu e atinsă: aceleași răspunsuri simulate ca în `tests/e2e`.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';

const git = (...args: string[]): string => execFileSync('git', args, { encoding: 'utf8' }).trim();
const radacina = git('rev-parse', '--show-toplevel');
const inCapturi = (cale: string) => resolve(radacina, '.capturi', cale);
const argumente = process.argv.slice(2);
const cerut = argumente[0]?.startsWith('-') === false ? argumente.shift()! : 'origin/main';
const baza = git('merge-base', 'HEAD', cerut);
const sursa = inCapturi('sursa');

/** Cu butonul Google, ca în producție. Valoarea nu contează: scriptul Google e simulat. */
const env = { ...process.env, VITE_GOOGLE_WEB_CLIENT_ID: 'capturi.apps.googleusercontent.com' };
const ruleaza = (cwd: string, comanda: string, args: string[], extra = {}) =>
  spawnSync(comanda, args, { cwd, stdio: 'inherit', env: { ...env, ...extra } }).status === 0;
const obligatoriu = (reusit: boolean, pas: string) => {
  if (!reusit) throw new Error(`${pas} n-a reușit; vezi mesajul de mai sus.`);
};
const construieste = (cwd: string, dist: string) =>
  obligatoriu(ruleaza(cwd, 'npx', ['vite', 'build', '--logLevel', 'warn', '--outDir', dist, '--emptyOutDir']), `Build-ul din ${cwd}`);
const fotografiaza = (dist: string, mod: 'all' | 'none') =>
  ruleaza(radacina, 'npx', ['playwright', 'test', '--config', 'tests/capturi', `--update-snapshots=${mod}`, ...argumente], { CAPTURI_DIST: dist });
const scoateSursa = () => {
  rmSync(sursa, { recursive: true, force: true });
  git('worktree', 'prune');
};

rmSync(inCapturi('.'), { recursive: true, force: true });
git('worktree', 'prune');
try {
  console.log(`Versiunea de plecare: ${git('log', '-1', '--format=%h %s', baza)}`);
  git('worktree', 'add', '--detach', '--quiet', sursa, baza);
  // Folderul e în repo, deci Node găsește singur `node_modules` de deasupra. Doar
  // o versiune cu alte dependențe și le instalează pe ale ei.
  const lock = (radacinaLui: string) => readFileSync(resolve(radacinaLui, 'package-lock.json'), 'utf8');
  if (lock(sursa) !== lock(radacina)) obligatoriu(ruleaza(sursa, 'npm', ['ci']), 'npm ci');
  construieste(sursa, inCapturi('dist-baza'));
} finally {
  scoateSursa();
}
construieste(radacina, inCapturi('dist-curent'));

obligatoriu(fotografiaza(inCapturi('dist-baza'), 'all'), 'Fotografierea versiunii de plecare');
if (fotografiaza(inCapturi('dist-curent'), 'none')) {
  console.log('\nNicio diferență vizuală.');
} else {
  console.error('\nSunt diferențe. Deschide .capturi/raport/index.html.');
  process.exitCode = 1;
}
