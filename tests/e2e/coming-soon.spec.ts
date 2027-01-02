import { test, expect } from '../support/playwright';
import { submitFormResponse } from '../support/responses';
import { functionHandler } from '../support/handlers';
import { HttpResponse } from 'msw';

import type { Locator, Page } from '@playwright/test';
import { META } from '../../src/shared/content/meta';
import { deriveEditionDates } from '../../src/shared/lib/config';
import { deriveEventStrings } from '../../src/shared/content/format';
import { SNAPSHOT_CONFIG } from '../../src/shared/content/eventConfig';

// E2e verifică BUILD-ul deployat, deci reperele vin din instantaneu — aceleași
// valori pe care le randează pagina cât timp configul publicat nu s-a schimbat.
const { LAUNCH_DATE } = deriveEditionDates(SNAPSHOT_CONFIG);
const { LAUNCH_EDITION_ORDINAL } = deriveEventStrings(SNAPSHOT_CONFIG);

/**
 * Pagina Coming Soon — ediția curentă de lansare: countdown + formular „Anunță-mă la lansare".
 * Testele mock-uiesc endpointul Supabase, deci nu scriu în baza de date reală.
 */

// Formularul trece prin funcția Edge `submit-form`, care verifică Turnstile
// înainte de a scrie — browserul nu mai inserează direct în PostgREST.

// Ceas fixat înainte de lansare (22 iulie 18:00) dar care AVANSEAZĂ în timp real
// — altfel, dacă rulăm testele după ora lansării, countdown-ul e „done" și
// cifrele dispar. Testele cu clock propriu (countdown expirat) îl suprascriu.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const base = new Date('2026-08-04T10:00:00+03:00').getTime();
    const start = performance.now();
    Date.now = () => base + (performance.now() - start);
  });
});

const openModal = async (page: Page): Promise<Locator> => {
  await page.goto('/?preview=soon');
  await page.getByRole('button', { name: /anunță-mă la lansare/i }).click();
  const modal = page.getByRole('dialog');
  await expect(modal).toBeVisible();
  return modal;
};

const fillValid = async (modal: Locator) => {
  await modal.getByPlaceholder('Popescu').fill('Test');
  await modal.getByPlaceholder('Andrei', { exact: true }).fill('Playwright');
  await modal.getByPlaceholder('andrei@email.ro').fill('pw@example.com');
  await modal.getByPlaceholder('07xx xxx xxx').fill('069123456');
};

test.describe('Coming Soon — ecran', () => {
  test('afișează titlul, badge-ul, countdown-ul și CTA-ul', async ({ page }) => {
    await page.goto('/?preview=soon');

    const title = page.locator("h1[data-css~=\"cs-title\"]");
    await expect(title).toContainText('Coming');
    await expect(title).toContainText('Soon');

    // Regex case-insensitive: CSS-ul aplică text-transform: uppercase pe badge.
    await expect(page.locator("[data-css~=\"cs-badge\"]")).toHaveText(
      new RegExp(`antrenament nou · ediția ${LAUNCH_EDITION_ORDINAL}`, 'i')
    );
    await expect(page.locator("[data-css~=\"cs-brand-meta\"]")).toHaveText(
      new RegExp(`run \\+ lift · ediția ${LAUNCH_EDITION_ORDINAL}`, 'i')
    );

    const units = page.locator("[data-css~=\"cs-cd-unit\"]");
    await expect(units).toHaveCount(4);
    for (const label of ['Zile', 'Ore', 'Minute', 'Secunde']) {
      await expect(units.filter({ hasText: label })).toBeVisible();
    }

    await expect(page.getByRole('button', { name: /anunță-mă la lansare/i })).toBeVisible();
  });

  test('countdown-ul are role=timer și cifre zero-padded', async ({ page }) => {
    await page.goto('/?preview=soon');
    await expect(page.getByRole('timer')).toBeVisible();
    const values = await page.locator("[data-css~=\"cs-cd-value\"]").allTextContents();
    expect(values).toHaveLength(4);
    for (const v of values) expect(v).toMatch(/^\d{2,}$/);
  });

  test('countdown-ul avansează (secundele se schimbă)', async ({ page }) => {
    await page.goto('/?preview=soon');
    const seconds = page.locator("[data-css~=\"cs-cd-unit\"]", { hasText: 'Secunde' }).locator("[data-css~=\"cs-cd-value\"]");
    const first = await seconds.textContent();
    await expect(seconds).not.toHaveText(first ?? '', { timeout: 3000 });
  });

  test('countdown expirat → cifrele dispar, CTA-ul rămâne', async ({ page }) => {
    // useCountdown citește ora doar prin Date.now() — e suficient să-l stubăm,
    // înainte ca bundle-ul aplicației să ruleze. Fixăm ceasul imediat DUPĂ
    // LAUNCH_DATE (derivat din EDITION) ca să nu depindă de o dată hardcodată.
    await page.addInitScript((fixed) => {
      Date.now = () => fixed;
    }, LAUNCH_DATE.getTime() + 1000);

    await page.goto('/?preview=soon');
    await expect(page.locator("[data-css~=\"cs-cd-unit\"]")).toHaveCount(0);
    await expect(page.getByRole('button', { name: /anunță-mă la lansare/i })).toBeVisible();
  });

  test('se randează corect pe mobil (375px) fără scroll orizontal', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 720 });
    await page.goto('/?preview=soon');

    await expect(page.locator("h1[data-css~=\"cs-title\"]")).toBeVisible();
    await expect(page.locator("[data-css~=\"cs-cd-unit\"]")).toHaveCount(4);
    await expect(page.getByRole('button', { name: /anunță-mă la lansare/i })).toBeVisible();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    );
    expect(overflow).toBeLessThanOrEqual(1);
  });

  test('titlul paginii și meta description descriu Run + Lift, nu evenimentul', async ({ page }) => {
    await page.goto('/?preview=soon');
    // Meta e statică, injectată în index.html la build/dev din content/meta.ts.
    await expect(page).toHaveTitle(META.title);
    const desc = await page.locator('meta[name="description"]').getAttribute('content');
    expect(desc).toBe(META.description);
  });

  test('landing-ul vechi (înscrieri, participanți) nu e randat', async ({ page }) => {
    await page.goto('/?preview=soon');
    await expect(page.locator("[data-css~=\"cs-root\"]")).toBeVisible();
    await expect(page.locator('#inscriere')).toHaveCount(0);
  });
});

test.describe('Coming Soon — formular „Anunță-mă la lansare"', () => {
  test('modalul are cele 4 câmpuri (Nume, Prenume, Email, Telefon)', async ({ page }) => {
    const modal = await openModal(page);
    await expect(modal.getByPlaceholder('Popescu')).toBeVisible();
    await expect(modal.getByPlaceholder('Andrei', { exact: true })).toBeVisible();
    await expect(modal.getByPlaceholder('andrei@email.ro')).toBeVisible();
    await expect(modal.getByPlaceholder('07xx xxx xxx')).toBeVisible();
  });

  test('submit valid (mock 201) → ecran de succes', async ({ page, network }) => {
    network.use(submitFormResponse());

    const modal = await openModal(page);
    await fillValid(modal);
    await modal.getByRole('button', { name: /^anunță-mă$/i }).click();

    await expect(page.getByRole('heading', { name: /te-am adăugat/i })).toBeVisible();
  });

  for (const width of [1280, 375]) {
    test(`verificarea refuzată de server (${width}px): spune să mai încerci, iar ce era scris rămâne`, async ({ page, network }) => {
      network.use(submitFormResponse({ status: 403, body: { error: 'captcha_failed' } }));
      await page.setViewportSize({ width, height: 800 });

      const modal = await openModal(page);
      await fillValid(modal);
      await modal.getByRole('button', { name: /^anunță-mă$/i }).click();

      await expect(page.getByText('Verificarea anti-bot nu a trecut. Încearcă din nou.', { exact: true })).toBeInViewport({ ratio: 1 });
      await expect(modal.getByPlaceholder('andrei@email.ro')).toHaveValue('pw@example.com');
      await expect(modal.getByPlaceholder('07xx xxx xxx')).toHaveValue('069123456');
    });
  }

  for (const width of [1280, 375]) {
    test(`cât trimite (${width}px): ce era scris se vede, nu se schimbă, iar focusul rămâne`, async ({ page, network }) => {
      let raspunde!: () => void;
      const poarta = new Promise<void>((r) => { raspunde = r; });
      network.use(functionHandler('submit-form', async () => {
        await poarta;
        return HttpResponse.json({ ok: true });
      }));
      await page.setViewportSize({ width, height: 800 });

      const modal = await openModal(page);
      await fillValid(modal);
      const email = modal.getByPlaceholder('andrei@email.ro');
      await email.press('Enter');
      await expect(modal.getByRole('button', { name: 'Se trimite…' })).toBeVisible();

      await email.press('End');
      await page.keyboard.type('m');
      await expect(email).toHaveValue('pw@example.com');
      await expect(email).not.toBeEditable();
      await expect(email).toBeFocused();

      raspunde();
      await expect(page.getByRole('heading', { name: /te-am adăugat/i })).toBeVisible();
    });
  }

  test('modalul se închide cu Esc și cu click pe overlay', async ({ page }) => {
    const modal = await openModal(page);
    await page.keyboard.press('Escape');
    await expect(modal).toHaveCount(0);

    await page.getByRole('button', { name: /anunță-mă la lansare/i }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.locator("[data-css~=\"cs-modal-overlay\"]").click({ position: { x: 5, y: 5 } });
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });

  for (const ecran of [{ width: 375, height: 553 }, { width: 844, height: 390 }]) {
    test(`fereastra care nu încape (${ecran.width}×${ecran.height}) se derulează de sus până jos`, async ({ page }) => {
      await page.setViewportSize(ecran);
      const modal = await openModal(page);
      // Rotița contează abia după ce fereastra ajunge la mărimea ei.
      await page.getByRole('dialog').evaluate((d) => Promise.all(d.getAnimations().map((a) => a.finished)));
      await page.mouse.move(ecran.width / 2, ecran.height / 2);

      await page.mouse.wheel(0, 2000);
      await expect(modal.getByRole('button', { name: /^anunță-mă$/i })).toBeInViewport({ ratio: 1 });
      await expect(modal.getByRole('link', { name: 'politica de confidențialitate' })).toBeInViewport({ ratio: 1 });

      await page.mouse.wheel(0, -2000);
      await expect(modal.getByRole('heading', { name: 'Anunță-mă la lansare' })).toBeInViewport({ ratio: 1 });
      await expect(modal.getByRole('button', { name: 'Închide' })).toBeInViewport({ ratio: 1 });
      await modal.getByRole('button', { name: 'Închide' }).click();
      await expect(page.getByRole('dialog')).toHaveCount(0);
    });
  }

  test('formularul funcționează și după expirarea countdown-ului', async ({ page, network }) => {
    await page.addInitScript(() => {
      const fixed = new Date('2026-08-04T18:00:01+03:00').getTime();
      Date.now = () => fixed;
    });
    network.use(submitFormResponse());

    const modal = await openModal(page);
    await fillValid(modal);
    await modal.getByRole('button', { name: /^anunță-mă$/i }).click();

    await expect(page.getByRole('heading', { name: /te-am adăugat/i })).toBeVisible();
  });
});
