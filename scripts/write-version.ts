/**
 * Ștampilează commit-ul în `dist/version.json`, ca CI-ul să verifice după deploy că
 * build-ul NOU e chiar cel live (poll pe `/version.json`).
 *
 * SHA-ul vine din env-ul de build al Vercel (`VERCEL_GIT_COMMIT_SHA`), altfel din
 * GitHub Actions (`GITHUB_SHA`), altfel din git local.
 */
import { writeFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { EDITION } from '../src/shared/content/edition';

const gitSha = () => {
  try {
    return execSync('git rev-parse HEAD').toString().trim();
  } catch {
    return 'unknown';
  }
};

const commit = process.env.VERCEL_GIT_COMMIT_SHA || process.env.GITHUB_SHA || gitSha();

const payload = {
  commit,
  builtAt: new Date().toISOString(),
  editie: EDITION.number,
  // Mediul cu care s-a compilat bundle-ul. Îl ștampilăm ca să se poată VERIFICA
  // de afară că mutarea de pe `*.vercel.app` pe domeniul evenimentului e activă:
  // ea pornește doar pe 'production', iar fiind un redirect din JS, un `curl` pe
  // pagină nu l-ar arăta. Aici se vede dintr-o cerere.
  vercelEnv: process.env.VERCEL_ENV ?? 'development',
};

writeFileSync(new URL('../dist/version.json', import.meta.url), JSON.stringify(payload) + '\n');
console.log(`✓ dist/version.json → commit ${commit.slice(0, 8)}, ediția ${EDITION.number}`);
