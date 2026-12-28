// @vitest-environment node
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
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
comanda="$4"; shift 4
while [ $# -gt 0 ]; do
  case "$1" in --key) cheie="$2"; shift 2;; --body) corp="$2"; shift 2;; --*) shift 2;; *) tinta="$1"; shift;; esac
done
[ "$comanda" != "$PICA" ] || exit 1
case "$comanda" in
  put-object) cp "$corp" "$BUCKET/$cheie";;
  get-object) cp "$BUCKET/$cheie" "$tinta"; [ -z "$STRICA" ] || echo stricat >> "$tinta";;
  list-objects-v2) ls "$BUCKET";;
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

it('săptămână de săptămână rămân ultimele patru', () => {
  inBucket(7, 14, 21, 28);
  expect(ruleaza().status).toBe(0);
  expect(ramase()).toEqual(nume(0, 7, 14, 21));
});

it('copiile făcute de mână nu scot copii pe care bucketul le ține blocate', () => {
  inBucket(1, 2, 3, 7, 14, 21, 28);
  expect(ruleaza().status).toBe(0);
  expect(ramase()).toEqual(nume(0, 1, 2, 3, 7, 14, 21));
});

it('după o pauză lungă rămân tot patru copii, oricât de vechi', () => {
  inBucket(90, 97, 104, 111);
  expect(ruleaza().status).toBe(0);
  expect(ramase()).toEqual(nume(0, 90, 97, 104));
});

it.each([
  ['urcarea pică', { PICA: 'put-object' }],
  ['copia din R2 diferă', { STRICA: '1' }],
])('dacă %s, rularea pică și copiile vechi rămân', (_, mediu) => {
  inBucket(7, 14, 21, 28, 35);
  expect(ruleaza(mediu).status).not.toBe(0);
  nume(7, 14, 21, 28, 35).forEach((n) => expect(existsSync(join(bucket, n))).toBe(true));
});
