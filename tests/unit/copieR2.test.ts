// @vitest-environment node
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, truncateSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';

/** `scripts/copie-r2.sh`, cu un `aws` fals care ține bucketul într-un dosar. */

const SCRIPT = resolve(__dirname, '../../scripts/copie-r2.sh');
let baza: string;
let bucket: string;
let fisier: string;

const AWS = `#!/bin/bash
[ "$2" = "https://cont.eu.r2.cloudflarestorage.com" ] || { echo "adresă greșită: $2" >&2; exit 1; }
comanda="$4"; shift 4; lista='ls "$BUCKET"'
while [ $# -gt 0 ]; do
  case "$1" in --query) [[ "$2" != max* ]] || lista='wc -c "$BUCKET"/* 2>/dev/null | sort -n | awk "END { print \\$1 + 0 }"'; shift 2;; --key) cheie="$2"; shift 2;; --body) corp="$2"; shift 2;; --*) shift 2;; *) tinta="$1"; shift;; esac
done
[ "$comanda" != "$PICA" ] || exit 1
case "$comanda" in
  put-object) cp "$corp" "$BUCKET/$cheie";;
  get-object) cp "$BUCKET/$cheie" "$tinta"; [ -z "$STRICA" ] || echo stricat >> "$tinta";;
  list-objects-v2) eval "$lista";;
  delete-object) rm "$BUCKET/$cheie";;
esac
`;

/** Numele unei copii făcute acum `zile` zile. */
const copie = (zile: number) =>
  `runlift-${new Date(Date.now() - zile * 86_400_000).toISOString().slice(0, 10).replaceAll('-', '')}-201900.sql.gz.age`;
const inBucket = (...zile: number[]) => zile.forEach((z) => writeFileSync(join(bucket, copie(z)), 'veche'));
const ruleaza = (mediu: Record<string, string> = {}) =>
  spawnSync('bash', [SCRIPT, fisier], {
    encoding: 'utf8',
    env: {
      PATH: `${join(baza, 'bin')}:${process.env.PATH}`, BUCKET: bucket, PICA: '', STRICA: '',
      R2_CONT: 'cont', R2_BUCKET: 'copii', AWS_ACCESS_KEY_ID: 'id', AWS_SECRET_ACCESS_KEY: 'secret', ...mediu,
    },
  });
const ramase = () => readdirSync(bucket).sort();
const nume = (...zile: number[]) => zile.map(copie).sort();

beforeEach(() => {
  baza = mkdtempSync(join(tmpdir(), 'copie-r2-'));
  bucket = join(baza, 'bucket');
  mkdirSync(bucket);
  mkdirSync(join(baza, 'bin'));
  writeFileSync(join(baza, 'bin/aws'), AWS);
  chmodSync(join(baza, 'bin/aws'), 0o755);
  fisier = join(baza, copie(0));
  writeFileSync(fisier, 'copie nouă');
});
afterEach(() => rmSync(baza, { recursive: true, force: true }));

it('prima copie ajunge în bucketul gol', () => {
  const r = ruleaza();
  expect(r.status, r.stderr).toBe(0);
  expect(ramase()).toEqual(nume(0));
});

it('copia nouă o înlocuiește pe cea veche', () => {
  inBucket(7);
  expect(ruleaza().status).toBe(0);
  expect(ramase()).toEqual(nume(0));
});

it('rămâne una singură și când s-au adunat mai multe', () => {
  inBucket(1, 7, 90);
  expect(ruleaza().status).toBe(0);
  expect(ramase()).toEqual(nume(0));
});

it('o copie mult mai mică nu o înlocuiește pe cea bună', () => {
  writeFileSync(join(bucket, copie(7)), 'veche'.repeat(20));
  const r = ruleaza();
  expect(r.status).not.toBe(0);
  expect(r.stderr).toContain('verifică întâi baza');
  expect(ramase()).toEqual(nume(7));
});

it('un fișier peste 100 MB nu se urcă', () => {
  inBucket(7);
  truncateSync(fisier, 100_000_001);
  const r = ruleaza();
  expect(r.status).not.toBe(0);
  expect(r.stderr).toContain('peste limita');
  expect(ramase()).toEqual(nume(7));
});

it.each([
  ['urcarea pică', { PICA: 'put-object' }],
  ['copia din R2 diferă', { STRICA: '1' }],
])('dacă %s, rularea pică și copia veche rămâne', (_, mediu) => {
  inBucket(7);
  expect(ruleaza(mediu).status).not.toBe(0);
  expect(existsSync(join(bucket, copie(7)))).toBe(true);
});
