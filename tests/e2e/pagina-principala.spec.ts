import { HttpResponse } from 'msw';
import { META } from '../../src/shared/content/meta';
import { installAdminResponses } from '../support/admin';
import { rpcHandler } from '../support/handlers';
import { submitFormResponse } from '../support/responses';
import { test, expect } from '../support/playwright';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('runlift_admin_token', 'token-e2e'));
});

test('din Site se alege pagina grupului drept pagină principală', async ({ page, network }) => {
  let homepageMode = 'race';
  installAdminResponses(network, {});
  network.use(
    rpcHandler('admin_set_homepage_mode', async ({ request }) => {
      homepageMode = (await request.json() as { p_mode: string }).p_mode;
      return HttpResponse.json(null);
    }),
    rpcHandler('public_homepage', () => HttpResponse.json({ homepage_mode: homepageMode })),
  );
  await page.goto('/admin#acum');
  const nav = page.getByRole('navigation', { name: 'Zone și ecrane' });
  await nav.getByRole('button', { name: 'Site', exact: true }).click();
  await expect(nav.getByRole('button', { name: 'Pagina principală', exact: true })).toHaveAttribute('aria-current', 'page');
  await expect(page).toHaveURL(/#pagina-principala$/);
  await expect(nav.getByRole('button', { name: 'Pagini', exact: true })).toHaveCount(0);

  const alegere = page.getByRole('combobox', { name: 'Pagina principală a site-ului' });
  await expect(alegere).toHaveValue('race');
  await alegere.selectOption('community');
  await page.getByRole('button', { name: 'Aplică pagina principală' }).click();
  await expect(page.getByText('Activă acum · Grupul de antrenament')).toBeVisible();

  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Noi suntem Run + Lift' })).toBeVisible();
  await expect(page).toHaveTitle(META.title);
});

test('publică setările Run + Lift și scoate sau readuce fotografii în carusel', async ({ page, network }) => {
  installAdminResponses(network, {});
  let saved: { revision: number; settings: Record<string, unknown> } = { revision: 0, settings: {} };
  network.use(
    rpcHandler('public_group_home_settings', () => HttpResponse.json(saved)),
    rpcHandler('admin_set_group_home_settings', async ({ request }) => {
      const write = await request.json() as { p_token: string; p_revision: number; p_settings: Record<string, unknown> };
      expect(write.p_token).toBe('token-e2e');
      expect(write.p_revision).toBe(saved.revision);
      saved = { revision: saved.revision + 1, settings: write.p_settings };
      return HttpResponse.json(saved);
    }),
  );
  await page.goto('/admin#pagina-principala');
  await page.getByRole('textbox', { name: 'Descriere', exact: true }).fill('O comunitate care se antrenează împreună.');
  await page.getByRole('slider', { name: 'Sus–jos' }).fill('35');
  await page.getByRole('slider', { name: 'Zoom' }).fill('125');
  const photos = page.getByRole('combobox', { name: 'Fotografie din carusel' });
  const save = page.getByRole('button', { name: 'Salvează și publică' });
  const photoPicker = page.getByRole('group', { name: 'Caruselul fotografiilor' });
  const selected = photoPicker.getByRole('button', { name: 'Circuit în parc', exact: true });
  await expect(selected).toHaveAttribute('aria-pressed', 'true');
  await photoPicker.getByRole('button', { name: 'Fotografia următoare' }).click();
  await expect(photoPicker.getByRole('button', { name: 'Ridicare cu girja' })).toHaveAttribute('aria-pressed', 'true');
  const running = photoPicker.getByRole('button', { name: 'Alergare în grup', exact: true });
  await running.click();
  await expect(photos).toHaveValue('tree-lined-group-run');
  await expect(running).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Scoate din carusel' }).click();
  await expect(photos.locator('option:checked')).toHaveText('Alergare în grup (scoasă)');
  expect(saved.revision).toBe(0);
  await save.click();
  await expect(page.getByText('Setările paginii au fost publicate.')).toBeVisible();
  expect(saved.settings.crops).toEqual({ 'park-circuit-team': { x: 50, y: 35, zoom: 125 } });
  await page.goto('/?preview=group');
  await expect(page.getByText('O comunitate care se antrenează împreună.')).toBeVisible();
  const gallery = page.getByRole('region', { name: 'Fotografii de la antrenamente' });
  await expect(gallery.locator('img').first()).toHaveCSS('object-position', '50% 35%');
  await expect(gallery.getByRole('button', { name: 'Alergare în grup' })).toHaveCount(0);
  expect(saved.settings.hiddenPhotos).toEqual(['tree-lined-group-run']);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/admin#pagina-principala');
  const hiddenRunning = photoPicker.getByRole('button', { name: 'Alergare în grup (scoasă)', exact: true });
  await hiddenRunning.click();
  await expect(hiddenRunning).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Readu în carusel' }).click();
  await running.press('ArrowRight');
  await expect(photoPicker.getByRole('button', { name: 'Genuflexiune cu haltera la piept' })).toHaveAttribute('aria-pressed', 'true');
  await save.click();
  await expect(page.getByText('Setările paginii au fost publicate.')).toBeVisible();
  await page.goto('/?preview=group');
  await expect(gallery.getByRole('button', { name: 'Alergare în grup' })).toHaveCount(1);
});

test('după „Anunță-mă" cardul următorului eveniment nu păstrează locul propoziției de sub formular', async ({ page, network }) => {
  installAdminResponses(network, {});
  network.use(submitFormResponse());
  await page.clock.setFixedTime(new Date('2030-01-01T10:00:00+02:00'));
  await page.goto('/?preview=group');
  const card = page.locator('#urmatorul-eveniment');
  const spatiu = () => card.evaluate((el) => { const c = getComputedStyle(el); return { sus: c.paddingTop, jos: c.paddingBottom }; });
  // Pe ecran lat propoziția atârnă sub formular: cât e formularul, jos e loc mai mult.
  const cuFormular = await spatiu();
  expect(parseFloat(cuFormular.jos)).toBeGreaterThan(parseFloat(cuFormular.sus));

  await card.getByLabel('Prenume').fill('Playwright');
  await card.getByLabel('Email').fill('pw@example.com');
  await card.getByRole('button', { name: 'Anunță-mă' }).click();
  await expect(card.getByRole('status')).toBeVisible();
  const trimis = await spatiu();
  expect(trimis.jos).toBe(trimis.sus);
});

test('cardul următorului eveniment ține propoziția despre politică în chenar la orice mărime a textului', async ({ page, network }) => {
  installAdminResponses(network, {});
  await page.clock.setFixedTime(new Date('2030-01-01T10:00:00+02:00'));
  await page.goto('/?preview=group');
  const card = page.locator('#urmatorul-eveniment');
  await expect(card.getByRole('link', { name: 'politica de confidențialitate' })).toBeVisible();

  // Cât iese propoziția din interiorul chenarului, pe latura unde iese cel mai mult (0 = încape).
  const iesire = () => card.evaluate((el) => {
    const c = el.getBoundingClientRect();
    const p = el.querySelector('form > p:last-child')!.getBoundingClientRect();
    return Math.max(0, Math.round(c.left + 1 - p.left), Math.round(p.right - c.right + 1), Math.round(c.top + 1 - p.top), Math.round(p.bottom - c.bottom + 1));
  });
  const afara: string[] = [];
  await page.evaluate(() => document.fonts.ready);
  const masoara = async (stare: string) => {
    for (const litera of [16, 20, 24, 32]) {
      await page.evaluate((px) => { document.documentElement.style.fontSize = `${px}px`; }, litera);
      for (const width of [1101, 1280, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        const px = await iesire();
        if (px) afara.push(`${litera}px, ${width}, ${stare}: ${px}px`);
      }
    }
  };

  await masoara('fără eroare');
  await card.getByRole('button', { name: 'Anunță-mă' }).click();
  await expect(card.getByText('Verifică câmpurile marcate cu roșu.')).toBeVisible();
  await masoara('cu eroare');
  expect(afara).toEqual([]);
});
