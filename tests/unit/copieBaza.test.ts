// @vitest-environment node
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';

/** `scripts/copie-baza.sh`, cu un `pg_dump` fals: nimic nu ajunge la o bază reală. */

const SCRIPT = resolve(__dirname, '../../scripts/copie-baza.sh');
let baza: string;
let copii: string;

const pgDump = (corp: string) => {
  writeFileSync(join(baza, 'bin/pg_dump'), `#!/bin/sh\ntouch "${baza}/pornit"\n${corp}\n`);
  chmodSync(join(baza, 'bin/pg_dump'), 0o755);
};
const ruleaza = (mediu: Record<string, string> = {}, dosar = copii) =>
  spawnSync('bash', [SCRIPT, dosar], {
    encoding: 'utf8',
    env: {
      PATH: `${join(baza, 'bin')}:${process.env.PATH}`, HOME: baza,
      PGHOST: 'baza.test', PGUSER: 'test', PGPASSWORD: 'parola-bazei', COPIE_PAROLA: 'parola-copiei', ...mediu,
    },
  });
const fisiere = () => (existsSync(copii) ? readdirSync(copii) : []);

beforeEach(() => {
  baza = mkdtempSync(join(tmpdir(), 'copie-baza-'));
  copii = join(baza, 'copii');
  mkdirSync(join(baza, 'bin'));
  pgDump('echo "date $*"');
});
afterEach(() => rmSync(baza, { recursive: true, force: true }));

it('copia se decriptează întreagă, cu conturile înaintea schemelor, și o citește doar proprietarul', () => {
  const r = ruleaza();
  expect(r.status, r.stderr).toBe(0);
  const cale = r.stdout.trim();
  expect(fisiere()).toEqual([cale.split('/').pop()]);
  expect(statSync(cale).mode & 0o077).toBe(0);
  const text = execFileSync(
    'bash', ['-c', 'openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -pass env:P -in "$F" | gunzip'],
    { encoding: 'utf8', env: { PATH: process.env.PATH, P: 'parola-copiei', F: cale } }
  );
  expect(text.trim().split('\n')).toEqual([
    'date --data-only --no-owner --table=auth.users --table=auth.identities',
    'date --no-owner --schema=public --schema=runlift',
    '-- COPIE COMPLETĂ',
  ]);
});

it('verifică certificatul serverului', () => {
  pgDump('echo "$PGSSLMODE"');
  const r = ruleaza();
  const text = execFileSync(
    'bash', ['-c', 'openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -pass env:P -in "$F" | gunzip'],
    { encoding: 'utf8', env: { PATH: process.env.PATH, P: 'parola-copiei', F: r.stdout.trim() } }
  );
  expect(text).toMatch(/^verify-full$/m);
});

it.each(['PGHOST', 'PGUSER', 'PGPASSWORD', 'COPIE_PAROLA'])('fără %s nu pornește copierea', (lipsa) => {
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
