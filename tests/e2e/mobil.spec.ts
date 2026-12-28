import { test, expect, type NetworkFixture } from '../support/playwright';
import { rpcResponse } from '../support/responses';
import { publicStats } from '../support/builders/public';
import type { Page } from '@playwright/test';

/**
 * Confortul pe telefon, pentru ambele intrări în formular (linkul direct și
 * landing-ul). Regula păzită aici e cea care nu se vede în niciun alt test:
 *
 *   un input sub 16px face Safari pe iOS să dea zoom la focus, iar layoutul
 *   sare în lateral la jumătatea completării.
 *
 * E ușor de reintrodus din greșeală, fiindcă stilurile sunt inline (deci bat
 * orice regulă din CSS) — de aici testul.
 */

const MIN_FONT_PX = 16;
const IPHONE = { width: 375, height: 812 };

test.use({ viewport: IPHONE });

const fixClock = (page: Page) =>
  page.addInitScript(() => {
    const fixed = new Date('2026-08-06T10:00:00+03:00').getTime();
    Date.now = () => fixed;
  });

const mockStats = (network: NetworkFixture) =>
  network.use(rpcResponse('public_stats', publicStats()));

const INTRARI = [
  { nume: 'linkul direct /inscriere', url: '/inscriere' },
  { nume: 'formularul de pe landing', url: '/?preview=landing' },
] as const;

test('landing: lista în încărcare încape la 320px', async ({ page, network }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await fixClock(page);
  // Verificăm și cadrul inițial, când fonturile web pot lipsi.
  await page.route('https://fonts.gstatic.com/**', (route) => route.abort());
  network.use(rpcResponse('public_stats', publicStats(), { latencyMs: 2500 }));
  await page.goto('/?preview=landing', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('[data-css~="e3-bib-skel"]').first()).toBeAttached();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth
  );
  expect(overflow).toBe(0);
});

test('homepage-ul grupului: culoarele pistei nu trec peste text, oricât de lungă e adresa', async ({ page, network }) => {
  const location = 'Strada Vadul lui Vodă 21/3, Chisinau, Moldova, MD-2042';
  network.use(rpcResponse('public_homepage', { homepage_mode: 'community', training_location: location }));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const program = page.getByRole('region', { name: 'Program și locație' });
  for (const width of [320, 390, 760, 761, 1024, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/');
    await expect(program.getByText(location)).toBeVisible();
    const atinse = await program.evaluate((rezervare) => {
      const cap = rezervare.parentElement!;
      const puncte = [...cap.parentElement!.querySelectorAll<SVGPathElement>('[aria-hidden="true"] path')].flatMap((linie) => {
        const matrice = linie.getScreenCTM()!, lungime = linie.getTotalLength();
        return Array.from({ length: 600 }, (_, i) => linie.getPointAtLength(lungime * i / 600).matrixTransform(matrice));
      });
      if (!puncte.length) return ['nu găsesc culoarele'];
      return [...cap.querySelectorAll('h1 span span, p, a')].filter((text) => {
        // Literele, nu blocul lor, care ține toată coloana.
        const litere = document.createRange();
        litere.selectNodeContents(text);
        const cutii = [...litere.getClientRects()];
        return puncte.some(({ x, y }) => cutii.some((c) => x > c.left - 8 && x < c.right + 8 && y > c.top - 8 && y < c.bottom + 8));
      }).map((text) => text.textContent);
    });
    expect(atinse, `la ${width}px`).toEqual([]);
  }
});

for (const url of ['/', '/?preview=landing', '/despre-noi', '/confidentialitate']) {
  test(`${url}: bara de sus stă pe loc la derulare și pagina nu iese în lateral`, async ({ page, network }) => {
    network.use(rpcResponse('public_homepage', { homepage_mode: 'community' }));
    await page.goto(url);
    const bara = page.getByRole('banner');
    await expect(bara).toHaveCSS('position', 'sticky');
    // Tremurul se vede doar în Safari, care nu rulează aici, deci păzim cauza lui: tăierea și izolarea pe același element.
    expect(await bara.evaluate((element) => {
      for (let sus = element.parentElement; sus; sus = sus.parentElement) {
        const { overflowX, isolation } = getComputedStyle(sus);
        if (overflowX !== 'visible' && isolation === 'isolate') return sus.className;
      }
      return null;
    })).toBeNull();
    await page.evaluate(() => window.scrollTo({ top: 600, behavior: 'instant' }));
    await expect.poll(() => bara.evaluate((element) => element.getBoundingClientRect().top)).toBe(12);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  });
}

test('homepage-ul grupului: fotografiile curg, se opresc din buton și se deschid la atingere', async ({ page, network }) => {
  network.use(rpcResponse('public_homepage', { homepage_mode: 'community' }));
  await page.goto('/');
  const galerie = page.getByRole('region', { name: 'Fotografii de la antrenamente' });
  await galerie.scrollIntoViewIfNeeded();
  const coloana = galerie.getByRole('list').first();
  // Față de galerie, nu de ecran: altfel derularea paginii ar trece drept mișcare.
  const sus = () => coloana.evaluate((c) => c.getBoundingClientRect().y - c.closest('section')!.getBoundingClientRect().y);
  const start = await sus();
  await expect.poll(sus).toBeLessThan(start);
  await galerie.getByRole('button', { name: 'Oprește mișcarea fotografiilor' }).click();
  // Pauza prinde abia la un cadru următor, iar până atunci coloana mai alunecă: măsurăm după ce a prins. În mers ar face vreo 5 px.
  await coloana.evaluate((c) => Promise.all(c.getAnimations().map((a) => a.ready)));
  const oprit = await sus();
  await page.waitForTimeout(300);
  expect(await sus()).toBeCloseTo(oprit, 0);
  // Prima fotografie poate să fi urcat deja din cadru, dacă pagina s-a încărcat greu.
  await galerie.getByRole('listitem').nth(1).getByRole('button').click();
  await expect(page.getByRole('dialog')).toBeVisible();
});

test('homepage-ul grupului: meniul încape în pagină la 320px', async ({ page, network }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  network.use(rpcResponse('public_homepage', { homepage_mode: 'community' }));
  await page.goto('/');
  const antet = (await page.getByRole('banner').boundingBox())!;
  expect(antet.x + antet.width).toBeLessThanOrEqual(320 - antet.x);
});

for (const { nume, url } of INTRARI) {
  test(`${nume}: niciun câmp sub ${MIN_FONT_PX}px, deci fără zoom la focus`, async ({ page, network }) => {
    await fixClock(page);
    mockStats(network);
    await page.goto(url);

    await expect(page.locator('form input:not([type=hidden]):not([type=checkbox])').first()).toBeVisible();

    const campuri = await page
      .locator('form input:not([type=hidden]):not([type=checkbox])')
      .evaluateAll((els) =>
        els.map((e) => ({
          name: (e as HTMLInputElement).name || (e as HTMLInputElement).placeholder,
          px: parseFloat(getComputedStyle(e).fontSize),
        }))
      );

    expect(campuri.length).toBeGreaterThan(0);
    for (const camp of campuri) {
      expect(camp.px, `„${camp.name}" e ${camp.px}px — sub ${MIN_FONT_PX} iOS dă zoom`).toBeGreaterThanOrEqual(
        MIN_FONT_PX
      );
    }
  });

  test(`${nume}: fără scroll orizontal la ${IPHONE.width}px`, async ({ page, network }) => {
    await fixClock(page);
    mockStats(network);
    await page.goto(url);

    await expect(page.locator('form input:not([type=hidden]):not([type=checkbox])').first()).toBeVisible();

    const depasire = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    );
    expect(depasire).toBeLessThanOrEqual(0);
  });
}

test('homepage de grup: Tab intră în meniul deschis, iar ieșirea din el îl închide', async ({ page }) => {
  await page.goto('/?preview=group');
  const nav = page.getByRole('navigation', { name: 'Navigare principală' });
  const meniu = nav.getByRole('button', { name: 'Meniu' });
  const primul = nav.getByRole('link', { name: 'Despre noi' });
  await expect(primul).toBeHidden();
  await meniu.focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  await expect(primul).toBeFocused();

  await page.keyboard.press('Escape');
  await expect(primul).toBeHidden();
  await expect(meniu).toBeFocused();

  await page.keyboard.press('Enter');
  await page.getByRole('link', { name: 'Solicită acces în grup' }).focus();
  await expect(meniu).toHaveAttribute('aria-expanded', 'false');
});
