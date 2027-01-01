import { test, expect, type NetworkFixture } from '../support/playwright';
import { rpcResponse, submitFormResponse } from '../support/responses';
import { functionHandler } from '../support/handlers';
import { HttpResponse } from 'msw';
import { publicStats } from '../support/builders/public';
import type { Locator, Page } from '@playwright/test';

/**
 * Ce a scris omul rămâne în formular, iar focusul ajunge pe un câmp pe care îl vede.
 * Toate cele trei intrări, pe ecran mare și pe telefon. Endpoint-urile sunt mock-uite.
 */

const deschide = async (page: Page, network: NetworkFixture, url: string) => {
  await page.addInitScript(() => {
    const fixed = new Date('2026-08-06T10:00:00+03:00').getTime();
    Date.now = () => fixed;
  });
  network.use(rpcResponse('public_stats', publicStats()));
  await page.goto(url);
};

const fereastraDeschisa = async (page: Page) => {
  await page.getByRole('link', { name: /înscrie-te/i }).first().click();
  const fereastra = page.getByRole('dialog', { name: /înscriere/i });
  await expect(fereastra).toBeVisible();
  return fereastra;
};

const INTRARI = [
  { nume: 'secțiunea de pe landing', url: '/?preview=landing', formular: async (page: Page) => page.locator('#inscriere') },
  { nume: 'fereastra', url: '/?preview=landing', formular: fereastraDeschisa },
  { nume: 'linkul direct', url: '/inscriere', formular: async (page: Page) => page.locator('main') },
];

const campuri = (loc: Locator) => ({
  nume: loc.getByPlaceholder('Popescu'),
  prenume: loc.getByPlaceholder('Ana', { exact: true }),
  telefon: loc.getByPlaceholder('07xx xxx xxx'),
  email: loc.getByPlaceholder('ana@email.ro'),
  data: loc.getByPlaceholder('zz.ll.aaaa'),
  acord: loc.locator('input[name="acord"]'),
});

const completeaza = async (loc: Locator) => {
  const c = campuri(loc);
  await c.nume.fill('Filip');
  await c.prenume.fill('Vladislav');
  await c.telefon.fill('069509949');
  await c.email.fill('pw@example.com');
  await c.data.fill('15.05.1994');
  await c.acord.check();
};

const trimite = (loc: Locator) => loc.getByRole('button', { name: /trimite înscrierea/i }).click();

/** Focusat, în ecran și neacoperit de bară sau de notificare. */
const asteaptaFocusVazut = async (camp: Locator) => {
  await expect(camp).toBeFocused();
  await expect(camp).toBeInViewport({ ratio: 1 });
  await expect.poll(() => camp.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === el;
  })).toBe(true);
};

const ECRANE = [
  { nume: 'ecran mare', viewport: { width: 1280, height: 720 } },
  { nume: 'telefon', viewport: { width: 375, height: 667 } },
];

for (const ecran of ECRANE) {
  test.describe(ecran.nume, () => {
    test.use({ viewport: ecran.viewport });

    for (const intrare of INTRARI) {
      test(`${intrare.nume}: doar data nașterii greșită → focus pe câmpul ei`, async ({ page, network }) => {
        await deschide(page, network, intrare.url);
        const loc = await intrare.formular(page);
        await completeaza(loc);
        await campuri(loc).data.fill('15.05');
        await trimite(loc);
        await asteaptaFocusVazut(campuri(loc).data);
      });

      test(`${intrare.nume}: doar acordul lipsă → focus pe bifă`, async ({ page, network }) => {
        await deschide(page, network, intrare.url);
        const loc = await intrare.formular(page);
        await completeaza(loc);
        await campuri(loc).acord.uncheck();
        await trimite(loc);
        await asteaptaFocusVazut(campuri(loc).acord);
      });

      test(`${intrare.nume}: după un refuz, panoul e întreg pe ecran`, async ({ page, network }) => {
        await deschide(page, network, intrare.url);
        network.use(submitFormResponse({ status: 403, body: { error: 'captcha_failed' } }));
        const loc = await intrare.formular(page);
        await completeaza(loc);
        await trimite(loc);
        await expect(loc.locator('[data-css*="e3-reg-panel-err"]')).toBeInViewport({ ratio: 1 });
      });
    }

    test('după o trimitere eșuată, fereastra și pagina țin tot ce s-a scris', async ({ page, network }) => {
      await deschide(page, network, '/?preview=landing');
      network.use(submitFormResponse({ status: 500, body: {} }));
      const fereastra = await fereastraDeschisa(page);
      await completeaza(fereastra);
      await trimite(fereastra);
      await fereastra.getByRole('button', { name: 'Încearcă din nou' }).click();

      const asteptat = async (loc: Locator) => {
        const c = campuri(loc);
        await expect(c.nume).toHaveValue('Filip');
        await expect(c.prenume).toHaveValue('Vladislav');
        await expect(c.telefon).toHaveValue('069509949');
        await expect(c.email).toHaveValue('pw@example.com');
        await expect(c.data).toHaveValue('15.05.1994');
        await expect(c.acord).toBeChecked();
      };
      await asteptat(fereastra);
      await page.keyboard.press('Escape');
      await expect(fereastra).toHaveCount(0);
      await asteptat(page.locator('#inscriere'));
      await asteptat(await fereastraDeschisa(page));

      // Nimic din ce s-a scris nu rămâne în browser: la reîncărcare formularul e gol.
      await page.reload();
      await expect(campuri(page.locator('main')).nume).toHaveValue('');
      await expect(campuri(page.locator('main')).data).toHaveValue('');
    });
  });
}

test('o valoare pusă fără eveniment de scriere rămâne cât ceasul paginii merge, și pleacă', async ({ page, network }) => {
  // Aici ceasul curge: pagina se redesenează în fiecare secundă, ca la un vizitator.
  await page.addInitScript(() => {
    const start = new Date('2026-08-06T10:00:00+03:00').getTime();
    Date.now = () => start + Math.round(performance.now());
  });
  const trimise: { data: Record<string, unknown> }[] = [];
  network.use(rpcResponse('public_stats', publicStats()), functionHandler('submit-form', async ({ request }) => {
    trimise.push(await request.json() as { data: Record<string, unknown> });
    return HttpResponse.json({}, { status: 500 });
  }));
  await page.goto('/?preview=landing');
  const loc = page.locator('#inscriere');
  const c = campuri(loc);
  await c.data.fill('15.05.1994');
  for (const [camp, valoare] of [[c.nume, 'Filip'], [c.prenume, 'Vladislav'], [c.telefon, '069509949'], [c.email, 'pw@example.com']] as const) {
    await camp.evaluate((el: HTMLInputElement, v) => { el.value = v; }, valoare);
  }
  await c.acord.evaluate((el: HTMLInputElement) => { el.checked = true; });
  await page.waitForTimeout(2_500);
  await expect(c.nume).toHaveValue('Filip');
  await expect(c.acord).toBeChecked();

  await trimite(loc);
  await loc.getByRole('button', { name: 'Încearcă din nou' }).click();
  expect(trimise.map((t) => t.data)).toMatchObject([{ nume: 'Vladislav Filip', telefon: '069509949', email: 'pw@example.com', acord: true }]);
  await expect(c.nume).toHaveValue('Filip');
  await expect(c.email).toHaveValue('pw@example.com');
  await expect(c.acord).toBeChecked();
});
