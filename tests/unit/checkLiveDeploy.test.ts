import { afterEach, describe, expect, it } from 'vitest';
import { spawn } from 'node:child_process';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * `scripts/check-live-deploy.mjs`, rulat exact ca în CI: un proces separat, judecat
 * după codul de ieșire. Un server local ține loc și de site, și de API-ul GitHub.
 */
const radacina = resolve(__dirname, '../..');
const ASTEPTAT = 'a'.repeat(40);
const ALTUL = 'b'.repeat(40);

const vercel = JSON.parse(readFileSync(resolve(radacina, 'vercel.json'), 'utf8')) as {
  headers: Array<{ headers: Array<{ key: string; value: string }> }>;
};
const CSP = vercel.headers
  .flatMap((h) => h.headers)
  .find((h) => h.key.toLowerCase() === 'content-security-policy')!.value;

/** Un răspuns al API-ului de comparație: un `status`, sau un cod HTTP de eroare. */
type Comparatie = string | number;

let server: Server | undefined;
afterEach(() => {
  server?.closeAllConnections();
  server?.close();
  server = undefined;
});

/** `comparatii` se consumă pe rând; ultima se repetă. */
const ruleaza = async (opt: {
  live: string;
  comparatii?: Comparatie[];
  csp?: string;
  timeoutMs?: number;
}) => {
  const cereri: Array<{ url: string; auth?: string }> = [];
  const comparatii = opt.comparatii ?? [];
  server = createServer((req, res) => {
    const url = req.url ?? '';
    if (url.startsWith('/version.json')) {
      res.end(JSON.stringify({ commit: opt.live }));
    } else if (url.startsWith('/repos/')) {
      const raspuns = comparatii[Math.min(cereri.length, comparatii.length - 1)] ?? 500;
      cereri.push({ url, auth: req.headers.authorization });
      if (typeof raspuns === 'number') res.statusCode = raspuns;
      res.end(JSON.stringify(typeof raspuns === 'number' ? {} : { status: raspuns }));
    } else {
      res.setHeader('content-security-policy', opt.csp ?? CSP);
      res.end('ok');
    }
  });
  await new Promise<void>((gata) => server!.listen(0, '127.0.0.1', gata));
  const baza = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  const proces = spawn(process.execPath, ['scripts/check-live-deploy.mjs'], {
    cwd: radacina,
    env: {
      PATH: process.env.PATH,
      EXPECTED_SHA: ASTEPTAT,
      SITE_URL: baza,
      GITHUB_API_URL: baza,
      GITHUB_REPOSITORY: 'om/repo',
      GITHUB_TOKEN: 'jeton-de-test',
      // Larg la cazurile de succes (se opresc singure), scurt la cele de eșec.
      TIMEOUT_MS: String(opt.timeoutMs ?? 10_000),
      INTERVAL_MS: '20',
    },
  });
  let iesire = '';
  proces.stdout.on('data', (d) => (iesire += d));
  proces.stderr.on('data', (d) => (iesire += d));
  const cod = await new Promise<number | null>((gata) => proces.on('close', gata));
  return { cod, iesire, cereri };
};

describe('verificarea post-deploy pe live', () => {
  it('trece când e live chiar commit-ul așteptat, fără să întrebe GitHub', async () => {
    const { cod, iesire, cereri } = await ruleaza({ live: ASTEPTAT });
    expect(iesire).toContain('✓ Deploy verificat pe live.');
    expect(cod).toBe(0);
    expect(cereri).toEqual([]);
  });

  it('trece când e live un commit mai nou, care îl conține pe cel așteptat', async () => {
    const { cod, iesire, cereri } = await ruleaza({ live: ALTUL, comparatii: ['ahead'] });
    expect(iesire).toContain('✓ Deploy verificat pe live.');
    expect(cod).toBe(0);
    // Ordinea contează: inversată, „mai vechi" ar ieși „mai nou".
    expect(cereri).toEqual([
      {
        url: `/repos/om/repo/compare/${ASTEPTAT}...${ALTUL}?per_page=1`,
        auth: 'Bearer jeton-de-test',
      },
    ]);
  });

  it.each(['behind', 'diverged'])('pică la timeout când commit-ul live e „%s"', async (status) => {
    const { cod, iesire } = await ruleaza({ live: ALTUL, comparatii: [status], timeoutMs: 200 });
    expect(iesire).toContain('Build-ul nou NU e live');
    expect(cod).toBe(1);
  });

  it('pică la timeout când versiunea live nu e un commit, fără s-o trimită la GitHub', async () => {
    const { cod, cereri } = await ruleaza({ live: 'unknown', comparatii: ['ahead'], timeoutMs: 200 });
    expect(cod).toBe(1);
    expect(cereri).toEqual([]);
  });

  it.each([404, 500])('o comparație care răspunde mereu %i nu e succes', async (http) => {
    const { cod, iesire } = await ruleaza({ live: ALTUL, comparatii: [http], timeoutMs: 200 });
    expect(iesire).toContain('comparația cu GitHub a eșuat');
    expect(iesire).toContain('Build-ul nou NU e live');
    expect(cod).toBe(1);
  });

  it('după o eroare a comparației reîncearcă și trece când GitHub răspunde', async () => {
    const { cod, iesire, cereri } = await ruleaza({ live: ALTUL, comparatii: [500, 'ahead'] });
    expect(iesire).toContain('comparația cu GitHub a eșuat');
    expect(cod).toBe(0);
    expect(cereri).toHaveLength(2);
  });

  it('verifică CSP-ul și când e live un commit mai nou', async () => {
    const { cod, iesire } = await ruleaza({
      live: ALTUL,
      comparatii: ['ahead'],
      csp: "connect-src 'self'",
    });
    expect(iesire).toContain('CSP live nu permite');
    expect(cod).toBe(1);
  });
});
