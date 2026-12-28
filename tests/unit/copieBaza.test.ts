// @vitest-environment node
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { afterEach, beforeEach, expect, it } from 'vitest';

/** `scripts/copie-baza.sh`, cu `pg_dump` și `age` false: nimic nu ajunge la o bază reală. */

const SCRIPT = resolve(__dirname, '../../scripts/copie-baza.sh');
let baza: string;
let copii: string;

const program = (nume: string, corp: string) => {
  writeFileSync(join(baza, 'bin', nume), `#!/bin/sh\n${corp}\n`);
  chmodSync(join(baza, 'bin', nume), 0o755);
};
const pgDump = (corp: string) => program('pg_dump', `touch "${baza}/pornit"\n${corp}`);
const ruleaza = (mediu: Record<string, string> = {}, dosar = copii) =>
  spawnSync('bash', [SCRIPT, dosar], {
    encoding: 'utf8',
    env: {
      PATH: `${join(baza, 'bin')}:${process.env.PATH}`, HOME: baza,
      PGHOST: 'baza.test', PGUSER: 'test', PGPASSWORD: 'parola-bazei', COPIE_CHEIE: 'age1cheie', ...mediu,
    },
  });
const fisiere = () => (existsSync(copii) ? readdirSync(copii) : []);
/** `age` fals scrie întâi cheia primită, apoi conținutul neschimbat. */
const deschide = (cale: string) => {
  const brut = readFileSync(cale);
  const capat = brut.indexOf('\n');
  return { cheie: brut.subarray(0, capat).toString(), text: gunzipSync(brut.subarray(capat + 1)).toString() };
};

beforeEach(() => {
  baza = mkdtempSync(join(tmpdir(), 'copie-baza-'));
  copii = join(baza, 'copii');
  mkdirSync(join(baza, 'bin'));
  pgDump('echo "date $*"');
  program('age', '[ "$1 $3" = "--recipient --output" ] || exit 2\n{ echo "$2"; cat; } > "$4"');
});
afterEach(() => rmSync(baza, { recursive: true, force: true }));

it('copia iese întreagă, închisă cu cheia publică, cu conturile înaintea schemelor, și o citește doar proprietarul', () => {
  const r = ruleaza();
  expect(r.status, r.stderr).toBe(0);
  const cale = r.stdout.trim();
  expect(fisiere()).toEqual([cale.split('/').pop()]);
  expect(statSync(cale).mode & 0o077).toBe(0);
  const { cheie, text } = deschide(cale);
  expect(cheie).toBe('age1cheie');
  expect(text.trim().split('\n')).toEqual([
    'date --data-only --no-owner --table=auth.users --table=auth.identities',
    'date --no-owner --schema=public --schema=runlift',
    '-- COPIE COMPLETĂ',
  ]);
});

it('verifică certificatul serverului cu cel al Supabase din repo', () => {
  pgDump('echo "$PGSSLMODE"; head -1 "$PGSSLROOTCERT"');
  const { text } = deschide(ruleaza().stdout.trim());
  expect(text).toMatch(/^verify-full\n-----BEGIN CERTIFICATE-----$/m);
});

it('dacă age pică, nu rămâne nicio copie', () => {
  program('age', 'touch "$4"; cat > /dev/null; exit 1');
  expect(ruleaza().status).not.toBe(0);
  expect(fisiere()).toEqual([]);
});

it.each(['PGHOST', 'PGUSER', 'PGPASSWORD', 'COPIE_CHEIE'])('fără %s nu pornește copierea', (lipsa) => {
  const r = ruleaza({ [lipsa]: '' });
  expect(r.status).not.toBe(0);
  expect(r.stderr).toContain(lipsa);
  expect(existsSync(join(baza, 'pornit'))).toBe(false);
});

it.each([
  ['prima parte', 'echo început; exit 1'],
  ['a doua parte', 'case "$*" in *--schema*) echo început; exit 1;; esac; echo conturi'],
])('dacă pg_dump pică la %s, nu rămâne nicio copie', (_, corp) => {
  pgDump(corp);
  expect(ruleaza().status).not.toBe(0);
  expect(fisiere()).toEqual([]);
});

it('refuză un dosar dintr-un repo git', () => {
  execFileSync('git', ['init', '-q', baza]);
  const r = ruleaza();
  expect(r.status).not.toBe(0);
  expect(r.stderr).toContain('repo git');
  expect(fisiere()).toEqual([]);
});
