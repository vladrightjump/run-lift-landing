import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { EDITION } from '../../src/shared/content/edition';
import { SUPABASE } from '../../src/shared/lib/config';
import {
  checkDeployConfig,
  checkTurnstileCsp,
  currentSupabaseRef,
  extractDirective,
  TURNSTILE_ORIGIN,
} from '../../src/shared/lib/deployConfig';
import type { VercelJson } from '../../src/shared/lib/deployConfig';

/**
 * Consistența configului de deploy — păzește regresia care a blocat înscrierile
 * în producție pe 4 august 2026: `vercel.json` avea CSP-ul `connect-src` rămas pe
 * proiectul Supabase vechi, așa că browserul bloca toate cererile spre backendul
 * nou, chiar dacă acesta funcționa perfect.
 *
 * Aceeași logică (`checkDeployConfig`) e rulată de gardă de build
 * (`scripts/check-deploy-config.ts`) înainte de `vite build`, deci un drift face
 * build-ul Vercel să pice.
 *
 * Nu folosim `new URL(..., import.meta.url)`: Vite transformă acel pattern într-o
 * referință de asset (URL servit din root), deci citirea de pe disc pică.
 */
const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const readRepoFile = (rel: string): string => readFileSync(resolve(repoRoot, rel), 'utf8');

const realFiles = () => ({
  vercelJson: readRepoFile('vercel.json'),
  indexHtml: readRepoFile('index.html'),
});

describe('checkDeployConfig — fișierele reale din repo', () => {
  it('nu raportează nicio problemă (CSP connect-src ↔ SUPABASE.url)', () => {
    expect(checkDeployConfig(realFiles())).toEqual([]);
  });

  it('connect-src permite exact originul Supabase din config', () => {
    const origin = new URL(SUPABASE.url).origin;
    const vercel = JSON.parse(realFiles().vercelJson) as {
      headers: Array<{ headers: Array<{ key: string; value: string }> }>;
    };
    const csp = vercel.headers
      .flatMap((h) => h.headers)
      .find((h) => h.key.toLowerCase() === 'content-security-policy');
    expect(csp?.value).toContain(origin);
  });
});

describe('mutarea pe runlift.md', () => {
  const { redirects } = JSON.parse(realFiles().vercelJson) as {
    redirects: Array<{ source: string; has: Array<{ value: string }>; destination: string; permanent: boolean }>;
  };
  const [regula] = redirects;
  // Vercel potrivește valoarea pe tot hostul.
  const prinde = (host: string) => new RegExp(`^(?:${regula.has[0].value})$`).test(host);

  it('adresele vechi duc la aceeași cale pe domeniul nou', () => {
    expect(['parktraining.fit', 'www.parktraining.fit', 'www.runlift.md'].every(prinde)).toBe(true);
    // `/:path*` nu prinde rădăcina pe Vercel: parktraining.fit/ rămânea o pagină albă.
    const cale = new RegExp(`^${regula.source}$`);
    const muta = (de: string) => de.replace(cale, regula.destination);
    expect(muta('/')).toBe(`${EDITION.urls.site}/`);
    expect(muta('/inscriere')).toBe(`${EDITION.urls.site}/inscriere`);
    expect(muta('/assets/main.js')).toBe(`${EDITION.urls.site}/assets/main.js`);
  });

  it('domeniul nou și preview-urile nu se redirecționează', () => {
    expect(['runlift.md', 'run-lift-landing-git-x.vercel.app', 'parktraining.fit.evil.example'].some(prinde)).toBe(false);
  });
});

/**
 * Antetele de care depinde banda cu clipuri.
 *
 * Nu trec prin `checkDeployConfig` (aceea păzește `connect-src` ↔ Supabase), dar
 * au aceeași proprietate neplăcută: dacă lipsesc, nimic nu crapă la build și
 * nimic nu se vede în dev — cardurile rămân goale abia în producție, unde
 * antetele chiar se aplică. Blocul ăsta a păzit o vreme originea greșită:
 * embed-urile Instagram au fost scoase, dar antetele lor au rămas.
 */
describe('CSP-ul lasă gazda video să intre', () => {
  const antet = (nume: string): string => {
    const vercel = JSON.parse(readRepoFile('vercel.json')) as {
      headers: Array<{ headers: Array<{ key: string; value: string }> }>;
    };
    return (
      vercel.headers
        .flatMap((h) => h.headers)
        .find((h) => h.key.toLowerCase() === nume.toLowerCase())?.value ?? ''
    );
  };

  it('`frame-src` permite gazda video, fără să piardă harta', () => {
    const csp = antet('Content-Security-Policy');
    const frameSrc = /frame-src([^;]*)/.exec(csp)?.[1] ?? '';
    expect(frameSrc).toContain('https://www.youtube-nocookie.com');
    // Regresia ușor de făcut: rescrii directiva și rămâi fără Google Maps.
    expect(frameSrc).toContain('https://www.google.com');
  });

  it('nu mai rămâne nicio origine Instagram în antete', () => {
    expect(antet('Content-Security-Policy')).not.toContain('instagram');
    expect(antet('Permissions-Policy')).not.toContain('instagram');
  });

  it('`script-src` rămâne „self" — playerul e un iframe, nu un script terț', () => {
    const csp = antet('Content-Security-Policy');
    const scriptSrc = /script-src([^;]*)/.exec(csp)?.[1] ?? '';
    expect(scriptSrc).not.toContain('youtube');
    expect(scriptSrc).not.toContain('instagram');
  });

  it('`Permissions-Policy` deleagă autoplay — altfel cardul central nu pornește', () => {
    expect(antet('Permissions-Policy')).toContain(
      'autoplay=(self "https://www.youtube-nocookie.com")'
    );
  });

  it('`Permissions-Policy` deleagă fullscreen, altfel butonul playerului e mort', () => {
    expect(antet('Permissions-Policy')).toContain(
      'fullscreen=(self "https://www.youtube-nocookie.com")'
    );
  });
});

describe('checkDeployConfig — detectează drift-ul', () => {
  const OLD_REF = 'iattqvakxcgepjiecgpf';

  it('raportează când connect-src e pe un proiect Supabase străin', () => {
    const badVercel = JSON.stringify({
      headers: [
        {
          headers: [
            {
              key: 'Content-Security-Policy',
              value: `default-src 'self'; connect-src 'self' https://${OLD_REF}.supabase.co; object-src 'none'`,
            },
          ],
        },
      ],
    });
    const problems = checkDeployConfig({ vercelJson: badVercel, indexHtml: '<!doctype html>' });
    expect(problems.length).toBeGreaterThan(0);
    expect(problems.join('\n')).toContain(OLD_REF);
  });

  it('raportează referință străină în index.html', () => {
    const good = realFiles();
    const problems = checkDeployConfig({
      vercelJson: good.vercelJson,
      indexHtml: `<link href="https://${OLD_REF}.supabase.co">`,
    });
    expect(problems.join('\n')).toContain(OLD_REF);
  });

  it('raportează lipsa headerului CSP', () => {
    const problems = checkDeployConfig({ vercelJson: '{}', indexHtml: '' });
    expect(problems.join('\n')).toMatch(/Content-Security-Policy/i);
  });

  it('currentSupabaseRef corespunde cu SUPABASE.url', () => {
    expect(SUPABASE.url).toContain(currentSupabaseRef());
  });
});

describe('CSP pentru Turnstile', () => {
  // Turnstile are nevoie de trei directive. Dacă lipsește vreuna, captcha pică
  // TĂCUT în producție și nimeni nu se mai poate înscrie — exact tiparul
  // regresiei din 4 august, de aceea îl prindem tot la build.
  const cspCu = (value: string) =>
    JSON.parse(
      JSON.stringify({ headers: [{ headers: [{ key: 'Content-Security-Policy', value }] }] })
    ) as VercelJson;

  it('fișierele reale permit challenges.cloudflare.com în toate cele trei directive', () => {
    const vercel = JSON.parse(realFiles().vercelJson) as VercelJson;
    expect(checkTurnstileCsp(vercel)).toEqual([]);
    for (const directive of ['script-src', 'frame-src', 'connect-src']) {
      expect(extractDirective(vercel, directive)).toContain(TURNSTILE_ORIGIN);
    }
  });

  it('raportează fiecare directivă care nu permite originul Turnstile', () => {
    const problems = checkTurnstileCsp(
      cspCu(`script-src 'self'; frame-src 'self'; connect-src 'self'`)
    );
    expect(problems).toHaveLength(3);
    expect(problems.join('\n')).toContain(TURNSTILE_ORIGIN);
  });

  it('raportează și când o singură directivă a rămas în urmă', () => {
    const problems = checkTurnstileCsp(
      cspCu(
        `script-src 'self' ${TURNSTILE_ORIGIN}; frame-src 'self'; connect-src 'self' ${TURNSTILE_ORIGIN}`
      )
    );
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('frame-src');
  });

  it('checkDeployConfig include verificarea Turnstile', () => {
    const fara = JSON.stringify({
      headers: [
        {
          headers: [
            {
              key: 'Content-Security-Policy',
              value: `default-src 'self'; script-src 'self'; frame-src 'self'; connect-src 'self' ${SUPABASE.url}`,
            },
          ],
        },
      ],
    });
    const problems = checkDeployConfig({ vercelJson: fara, indexHtml: '<!doctype html>' });
    expect(problems.join('\n')).toContain(TURNSTILE_ORIGIN);
  });
});

/**
 * Shell-urile nu mai poartă scriptul de analitice.
 *
 * Amândouă au avut luni de zile un bloc comentat cu
 * `<script src="/_vercel/insights/script.js">`, plus o invitație explicită în
 * `BACKLOG.md` să-l decomentezi. Numărătoarea se pornește acum din
 * `lib/analytics.ts`, iar decomentarea aceea ar însemna două încărcări ale
 * aceluiași script și două numărători pentru fiecare vizită — fără ca nimic să
 * crape vizibil. De-aia proprietatea e verificată, nu doar documentată.
 */
/**
 * `Referrer-Policy` e a doua jumătate a redactării tokenurilor.
 *
 * `beforeSend` din `lib/analytics.ts` rescrie `event.url`, dar Vercel stochează
 * și un câmp *Referrer*, pe care `BeforeSendEvent` nu-l expune — deci nu se
 * poate rescrie din cod. Sub `strict-origin-when-cross-origin`, o navigare
 * SAME-ORIGIN trimite URL-ul COMPLET ca referrer. Iar `/confirmare`,
 * `/unsubscribe` și `/renunt` au toate un logo `<a href="/">` în antet: un
 * click pe el de pe `?token=X` ar fi trimis tokenul ca referrer al vizualizării
 * următoare, ocolind complet lista albă.
 *
 * `strict-origin` schimbă EXACT acel caz și nimic altceva: cross-origin trimitea
 * deja doar originea sub politica veche, deci datele de referrer extern (de unde
 * vine traficul) rămân identice. Cele două `iframe`-uri care au nevoie de altă
 * politică — harta și playerul — o poartă ca atribut pe element, iar acela bate
 * antetul de document.
 */
describe('Referrer-Policy nu lasă tokenurile să iasă pe ușa din dos', () => {
  const referrerPolicy = (): string => {
    const vercel = JSON.parse(readRepoFile('vercel.json')) as {
      headers: Array<{ headers: Array<{ key: string; value: string }> }>;
    };
    return (
      vercel.headers
        .flatMap((h) => h.headers)
        .find((h) => h.key.toLowerCase() === 'referrer-policy')?.value ?? ''
    );
  };

  it('e `strict-origin` — originea, niciodată calea', () => {
    expect(referrerPolicy()).toBe('strict-origin');
  });

  it('NU e politica din care scapă calea pe navigări same-origin', () => {
    expect(referrerPolicy()).not.toBe('strict-origin-when-cross-origin');
    expect(referrerPolicy()).not.toBe('unsafe-url');
    expect(referrerPolicy()).not.toBe('no-referrer-when-downgrade');
  });
});

describe('shell-urile HTML nu încarcă singure analiticele', () => {
  it.each(['index.html', 'antrenament.html'])('%s nu pomenește `_vercel/insights`', (shell) => {
    expect(readRepoFile(shell)).not.toContain('_vercel/insights');
  });

  it.each(['index.html', 'antrenament.html'])('%s nu pomenește `speed-insights`', (shell) => {
    expect(readRepoFile(shell)).not.toContain('speed-insights');
  });
});

describe('vercel.json — deploy doar via CI', () => {
  it('auto-deploy-ul git pe main e dezactivat (CI e singurul care face deploy)', () => {
    const vercel = JSON.parse(realFiles().vercelJson) as {
      git?: { deploymentEnabled?: Record<string, boolean> };
    };
    expect(vercel.git?.deploymentEnabled?.main).toBe(false);
  });
});
