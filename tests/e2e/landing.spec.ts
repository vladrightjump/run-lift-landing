import { test, expect, createMockNetwork, type NetworkFixture } from '../support/playwright';
import { createHandlers } from '../support/handlers';
import { rpcResponse } from '../support/responses';
import { publicStats } from '../support/builders/public';
import { deriveEventStrings } from '../../src/shared/content/format';
import { deriveEditionDates } from '../../src/shared/lib/config';
import { SNAPSHOT_CONFIG } from '../../src/shared/content/eventConfig';
import { DEFAULT_TEXTS } from '../../src/shared/content/eventTexts';
import { publicConfig } from '../support/builders/config';

const { HERO_KICKER, EVENT_WHEN, EVENT_WHERE, EVENT_START_TIME } =
  deriveEventStrings(SNAPSHOT_CONFIG);
const { LAUNCH_DATE } = deriveEditionDates(SNAPSHOT_CONFIG);
const TOTAL_SLOTS = SNAPSHOT_CONFIG.slots.total;

/**
 * Landing-ul ediției curente — conținut + logica de reveal.
 * public_stats e mock-uit (fără DB reală). Ceasul e fixat înainte de eveniment
 * (dar avansează), ca să fie și după ora lansării (deci „/" arată landing-ul),
 * și înainte de eveniment (deci countdown-ul de start e activ).
 */

const EMPTY = publicStats();

const mockStats = (network: NetworkFixture, body: unknown) =>
  network.use(rpcResponse('public_stats', body));

test.beforeEach(async ({ page, network }) => {
  await page.addInitScript(() => {
    const base = new Date('2026-08-06T10:00:00+03:00').getTime();
    const start = performance.now();
    Date.now = () => base + (performance.now() - start);
  });
  mockStats(network, EMPTY);
});

test.describe('App — comutarea Coming Soon ↔ landing', () => {
  test('?preview=soon forțează Coming Soon', async ({ page }) => {
    await page.goto('/?preview=soon');
    await expect(page.locator("[data-css~=\"cs-root\"]")).toBeVisible();
    await expect(page.locator('#inscriere')).toHaveCount(0);
  });

  test('?preview=landing forțează landing-ul', async ({ page }) => {
    await page.goto('/?preview=landing');
    await expect(page.locator('#inscriere')).toBeVisible();
    await expect(page.locator("[data-css~=\"cs-root\"]")).toHaveCount(0);
  });

  test('după ora lansării, „/" arată singur landing-ul (fără param)', async ({ page }) => {
    // Ceasul din beforeEach e înainte de LAUNCH_DATE, deci pentru acest test îl
    // mutăm imediat după lansare (derivat din EDITION) ca „/" să comute pe landing.
    await page.addInitScript((fixed) => {
      Date.now = () => fixed;
    }, LAUNCH_DATE.getTime() + 1000);
    await page.goto('/');
    await expect(page.locator('#inscriere')).toBeVisible();
    await expect(page.locator("[data-css~=\"cs-root\"]")).toHaveCount(0);
  });
});

test.describe('Landing — conținut', () => {
  test('topbar: countdown de start (role=timer) care avansează', async ({ page }) => {
    await page.goto('/?preview=landing');
    const timer = page.getByRole('timer');
    await expect(timer).toBeVisible();
    const first = await timer.textContent();
    await expect(timer).not.toHaveText(first ?? '', { timeout: 3000 });
  });

  test('hero: „Hyrox Trial" și kicker-ul ediției', async ({ page }) => {
    await page.goto('/?preview=landing');
    const h1 = page.getByRole('heading', { level: 1 });
    await expect(h1).toContainText('Hyrox');
    await expect(h1).toContainText('Trial');
    await expect(page.getByText(HERO_KICKER)).toBeVisible();
  });

  test('textele ediției vin din documentul publicat și încap pe telefon', async ({ page, network }) => {
    network.use(rpcResponse('public_config', publicConfig({
      texts: { ...DEFAULT_TEXTS, heroTitle: 'Antrenament special de Anul Nou', summary: ['Un singur punct'] },
    })));
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/?preview=landing');
    await expect(page.locator('[data-css~="e3-hero-title"] > *')).toHaveText(['Antrenament special de Anul', 'Nou']);
    await expect(page.getByText('Un singur punct')).toBeVisible();
    const depasire = await page.locator('[data-css~="e3-hero-title"]').evaluate((titlu) =>
      Math.max(...[...titlu.children].map((e) => e.getBoundingClientRect().right)) - document.documentElement.clientWidth);
    expect(depasire).toBeLessThanOrEqual(0);
  });

  test('formatul și „Pe scurt” vin din documentul publicat', async ({ page, network }) => {
    const [prima, ...restul] = DEFAULT_TEXTS.steps;
    network.use(rpcResponse('public_config', publicConfig({
      texts: {
        ...DEFAULT_TEXTS,
        formatIntro: 'O introducere nouă',
        steps: [{ name: 'START', intro: 'O etapă nouă', details: ['Un detaliu nou'] }, ...restul],
        summary: ['Un punct nou'],
      },
    })));
    await page.goto('/?preview=landing');
    await expect(page.getByText('O introducere nouă')).toBeVisible();
    await expect(page.getByRole('tab', { name: 'START' })).toBeVisible();
    await expect(page.getByRole('tabpanel')).toContainText('O etapă nouă');
    await expect(page.getByRole('tabpanel')).toContainText('Un detaliu nou');
    await expect(page.getByText(prima.intro)).toHaveCount(0);

    await page.goto('/inscriere');
    await page.getByRole('button', { name: /pe scurt/i }).click();
    await expect(page.getByText('Un punct nou')).toBeVisible();
  });

  test('format: etapele RUN / LIFT / REPEAT', async ({ page }) => {
    await page.goto('/?preview=landing');
    for (const t of ['RUN', 'LIFT', 'REPEAT']) {
      await expect(page.getByText(t, { exact: true })).toBeVisible();
    }
  });

  test('format pe telefon: atingerea lui REPEAT arată detaliile REPEAT, fără scroll orizontal', async ({
    browser,
  }) => {
    const ctx = await browser.newContext({ viewport: { width: 360, height: 740 }, hasTouch: true });
    const page = await ctx.newPage();
    await page.addInitScript(() => {
      const base = new Date('2026-08-06T10:00:00+03:00').getTime();
      const start = performance.now();
      Date.now = () => base + (performance.now() - start);
    });
    const { network, unhandled } = createMockNetwork(ctx, createHandlers({ public_stats: EMPTY }));
    await network.enable();
    await page.goto('/?preview=landing');
    const repeat = page.getByRole('tab', { name: /REPEAT/ });
    await repeat.scrollIntoViewIfNeeded();
    await repeat.tap();
    await expect(repeat).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('tabpanel')).toContainText(DEFAULT_TEXTS.steps[2].intro);
    const depasire = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    );
    expect(depasire).toBeLessThanOrEqual(0);
    await network.disable();
    expect(unhandled).toEqual([]);
    await ctx.close();
  });

  test('locația: data, adresa și ora de start', async ({ page }) => {
    await page.goto('/?preview=landing');
    await expect(page.getByText(EVENT_WHERE).first()).toBeVisible();
    await expect(page.getByText(EVENT_WHEN).first()).toBeVisible();
    await expect(page.getByText(EVENT_START_TIME, { exact: true }).first()).toBeVisible();
  });

  test('footer: organizatorii și Instagramul comunității', async ({ page }) => {
    await page.goto('/?preview=landing');
    await expect(page.getByText('+373 69 509 949')).toBeVisible();
    // Căutarea e ancorată în footer: banda de clipuri poartă ACELAȘI handle în
    // linkul ei, deci un `getByRole` pe toată pagina devine ambiguu în ziua în
    // care intră primul clip real — exact ce s-a și întâmplat.
    await expect(
      page.getByRole('contentinfo').getByRole('link', { name: '@we_run_and_lift' })
    ).toHaveAttribute('href', /instagram\.com\/we_run_and_lift/);
  });

  test('nu are scroll orizontal pe mobil (375px)', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await page.goto('/?preview=landing');
    await expect(page.locator('#inscriere')).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    );
    expect(overflow).toBeLessThanOrEqual(1);
  });
});

test.describe('Landing — lista de participanți (din public_stats)', () => {
  test('afișează numele mascate și numărul când există înscriși', async ({ page, network }) => {
    mockStats(network, {
      count: 2,
      participants: [
        { nume: 'Vlad F.', echipa: '' },
        { nume: 'Ana P.', echipa: '' },
      ],
      waitlist: 0,
    });
    await page.goto('/?preview=landing');

    await expect(page.getByText('Vlad F.')).toBeVisible();
    await expect(page.getByText('Ana P.')).toBeVisible();
    // `exact`, altfel „2 / 16" se potrivește și cu „12 / 16" din contorul
    // „Locuri rămase" de alături, iar testul pică pe potrivire dublă ori de
    // câte ori rămân exact 12 locuri. Se vedea sub `npm run verify`, unde
    // build-ul de dinainte încarcă mașina destul cât să se schimbe cursa.
    await expect(page.getByText(`2 / ${TOTAL_SLOTS}`, { exact: true })).toBeVisible();
  });

  test('gol → mesajul „fii primul"', async ({ page, network }) => {
    mockStats(network, EMPTY);
    await page.goto('/?preview=landing');
    await expect(page.getByText(/fii primul/i)).toBeVisible();
  });
});

/**
 * Poarta de mediu a numărătorii de trafic.
 *
 * `pornesteAnalitice` cere scriptul DOAR când `BUILD_VERCEL_ENV` e 'production'.
 * Aici ștampila e 'development', deci nu trebuie să plece nimic — și contează că
 * rulează pe `dist/`, fiindcă `import.meta.env.PROD` e adevărat exact acolo.
 * Dacă cineva mută poarta pe el, testul pică, în loc să pice producția cu 404 la
 * fiecare vizită (motivul pentru care blocurile de `<script>` au fost scoase în
 * august).
 *
 * TEETH DOAR SUB `E2E_PREVIEW=1` — adică sub `npm run verify` și sub CI. Pe
 * dev server (`npm run dev`, ținta implicită) `BUILD_VERCEL_ENV` e 'development'
 * orice s-ar întâmpla, deci testul trece vacuu. Verificat prin construirea
 * dist-ului cu `VERCEL_ENV=production`: sub preview pică exact pe cererea
 * `/_vercel/insights/script.js`, pe dev server trece oricum.
 */
test.describe('Analitice — tăcute în afara producției', () => {
  test('la încărcare nu pleacă nicio cerere de analitice', async ({ page }) => {
    const cereri: string[] = [];
    page.on('request', (r) => {
      const url = r.url();
      if (url.includes('_vercel/insights') || url.includes('vercel-scripts.com')) {
        cereri.push(url);
      }
    });

    await page.goto('/?preview=landing');
    await expect(page.locator('#inscriere')).toBeVisible();
    await page.waitForTimeout(500);

    expect(cereri).toEqual([]);
  });

  test('niciun shell nu poartă scriptul în HTML-ul servit', async ({ page }) => {
    for (const cale of ['/', '/antrenament']) {
      const raspuns = await page.request.get(cale);
      // Fără asta, un 404 ar fi trecut testul: corpul lui nu conține nici el
      // „_vercel/insights". Adică exact un test care nu verifică nimic.
      expect(raspuns.ok(), `${cale} trebuie servit, nu 404`).toBe(true);
      expect(await raspuns.text()).not.toContain('_vercel/insights');
    }
  });
});
