/**
 * Verificare post-deploy pe LIVE (rulată de CI după ce a declanșat deploy-ul):
 *  1) build-ul NOU e chiar sus? — poll pe `/version.json` până când commit-ul live e
 *     EXPECTED_SHA sau un urmaș al lui. Deploy hook-ul construiește mereu vârful lui
 *     `main`, deci la două merge-uri apropiate commit-ul primului poate să nu ajungă
 *     niciodată live singur: ajunge inclus în următorul;
 *  2) CSP-ul live permite originul Supabase din `vercel.json`? — exact regresia din 4 aug.
 *
 * Iese cu cod != 0 (CI roșu) dacă build-ul nu apare în timeout sau CSP-ul e greșit.
 * Node pur (fetch global, Node ≥18) — fără toolchain, ca job-ul de deploy să fie ușor.
 *
 * Env: EXPECTED_SHA (obligatoriu), SITE_URL (default parktraining.fit), TIMEOUT_MS,
 * INTERVAL_MS. Pentru comparația de commituri: GITHUB_REPOSITORY și GITHUB_API_URL
 * (puse de GitHub Actions) și GITHUB_TOKEN (opțional; fără el, limita API e mică).
 */
import { readFileSync } from 'node:fs';

const SITE = (process.env.SITE_URL ?? 'https://parktraining.fit').replace(/\/+$/, '');
const EXPECTED = process.env.EXPECTED_SHA;
const TIMEOUT_MS = Number(process.env.TIMEOUT_MS ?? 180_000);
const INTERVAL_MS = Number(process.env.INTERVAL_MS ?? 5_000);
const GITHUB_API = process.env.GITHUB_API_URL ?? 'https://api.github.com';
const REPO = process.env.GITHUB_REPOSITORY ?? 'vladrightjump/run-lift-landing';
const TOKEN = process.env.GITHUB_TOKEN;

if (!EXPECTED) {
  console.error('✗ EXPECTED_SHA lipsește (setează-l la commit-ul deployat).');
  process.exit(2);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const bust = () => `cb=${Math.random().toString(36).slice(2)}`;
const connectSrcOf = (csp) => (/connect-src([^;]*)/i.exec(csp || '')?.[1] ?? '').trim();

const liveCommit = async () => {
  try {
    const res = await fetch(`${SITE}/version.json?${bust()}`, { cache: 'no-store' });
    if (!res.ok) return null;
    return (await res.json())?.commit ?? null;
  } catch {
    return null;
  }
};

// Relația dintre două commituri nu se schimbă, deci un răspuns primit nu se mai cere.
const relatii = new Map();

/**
 * Unde e commit-ul live față de EXPECTED, după GitHub: `identical`, `ahead` (îl
 * conține), `behind` sau `diverged`. `null` = nu știm (eroare, commit necunoscut):
 * nu e niciodată succes, se reîncearcă la următorul poll.
 */
const relatiaCu = async (commit) => {
  if (commit === EXPECTED) return 'identical';
  if (!/^[0-9a-f]{40}$/i.test(commit ?? '')) return null;
  if (relatii.has(commit)) return relatii.get(commit);
  try {
    const res = await fetch(
      `${GITHUB_API}/repos/${REPO}/compare/${EXPECTED}...${commit}?per_page=1`,
      {
        headers: {
          accept: 'application/vnd.github+json',
          ...(TOKEN ? { authorization: `Bearer ${TOKEN}` } : {}),
        },
        signal: AbortSignal.timeout(10_000),
      }
    );
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const status = (await res.json())?.status;
    if (!status) throw new Error('răspuns fără `status`');
    relatii.set(commit, status);
    return status;
  } catch (e) {
    console.log(`… comparația cu GitHub a eșuat (${e.message}); reîncerc`);
    return null;
  }
};

// 1) așteaptă ca build-ul EXPECTED, sau unul care îl conține, să fie live
const started = Date.now();
let live = null;
let relatie = null;
let eSus = false;
while (Date.now() - started < TIMEOUT_MS) {
  live = await liveCommit();
  relatie = await relatiaCu(live);
  eSus = relatie === 'identical' || relatie === 'ahead';
  if (eSus) break;
  console.log(
    `… aștept build-ul ${EXPECTED.slice(0, 8)} ` +
      `(live acum: ${live ? live.slice(0, 8) : 'n/a'}, relație: ${relatie ?? 'necunoscută'})`
  );
  await sleep(INTERVAL_MS);
}
if (!eSus) {
  console.error(
    `✗ Build-ul nou NU e live după ${Math.round((Date.now() - started) / 1000)}s ` +
      `(live: ${live ?? 'n/a'}, așteptat: ${EXPECTED.slice(0, 8)}, relație: ${relatie ?? 'necunoscută'}).`
  );
  process.exit(1);
}
console.log(
  relatie === 'identical'
    ? `✓ Build ${EXPECTED.slice(0, 8)} e live pe ${SITE}.`
    : `✓ Pe ${SITE} e live ${live.slice(0, 8)}, mai nou, care include ${EXPECTED.slice(0, 8)}.`
);

// 2) CSP-ul live trebuie să permită originul Supabase din vercel.json
const vercel = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'));
const cspValue = (vercel.headers ?? [])
  .flatMap((h) => h.headers ?? [])
  .find((h) => h.key.toLowerCase() === 'content-security-policy')?.value;
const supaOrigin = /https:\/\/[a-z0-9]+\.supabase\.co/i.exec(connectSrcOf(cspValue))?.[0];

const headRes = await fetch(`${SITE}/?${bust()}`, { cache: 'no-store' });
const liveConnect = connectSrcOf(headRes.headers.get('content-security-policy'));
if (supaOrigin && !liveConnect.includes(supaOrigin)) {
  console.error(`✗ CSP live nu permite ${supaOrigin} (live connect-src: "${liveConnect}").`);
  process.exit(1);
}
console.log(`✓ CSP live permite ${supaOrigin ?? '(origin Supabase negăsit în vercel.json)'}.`);
console.log('✓ Deploy verificat pe live.');
