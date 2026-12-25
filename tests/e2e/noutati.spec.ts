import { HttpResponse } from 'msw';
import type { Noutate } from '../../src/features/admin/noutati/api';
import { test, expect } from '../support/playwright';
import { installAdminResponses } from '../support/admin';
import { noutate } from '../support/builders/noutati';
import { rpcHandler } from '../support/handlers';

/** Noutățile din admin: ce apare pe ecran cât e deschis și ce rămâne în clopoțel. */
const veche = noutate({ id: 'vot-vechi', nume: 'Igor Groza' });

test.beforeEach(async ({ page }) => {
  await page.clock.install();
  await page.addInitScript(() => localStorage.setItem('runlift_admin_token', 'token-e2e'));
});

for (const [ecran, viewport] of [['telefon', { width: 390, height: 844 }], ['calculator', { width: 1440, height: 900 }]] as const) {
  test(`cine vine apare pe loc și rămâne în clopoțel, pe ${ecran}`, async ({ page, network }) => {
    await page.setViewportSize(viewport);
    let lista: Noutate[] = [veche];
    installAdminResponses(network, { admin_noutati: () => lista });
    await page.goto('/admin');
    // Ce era deja în listă la prima deschidere nu e o noutate.
    await expect(page.getByRole('button', { name: 'Noutăți', exact: true })).toBeVisible();
    const zona = page.getByRole('log', { name: 'Notificări' });
    await expect(zona).toBeEmpty();

    lista = [noutate(), veche];
    await page.clock.runFor(15_000);
    await expect(zona.getByText('Ana Postică vine la antrenament')).toBeVisible();
    await expect(zona.getByText('joi, 8 oct, 06:10 · 9 vin')).toBeVisible();
    const clopotel = page.getByRole('button', { name: 'Noutăți, 1 necitite' });
    await expect(clopotel).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);

    // Pleacă singură; numărul rămâne până deschizi lista, și după reîncărcare.
    await page.clock.runFor(9_000);
    await expect(zona).toBeEmpty();
    await page.reload();
    await expect(clopotel).toBeVisible();
    await expect(zona).toBeEmpty();
    await clopotel.click();
    const panou = page.getByRole('dialog', { name: 'Noutăți' });
    await expect(panou.getByRole('button', { name: /Ana Postică.*Nou/ })).toBeVisible();
    await expect(panou.getByRole('button', { name: /Igor Groza/ })).not.toContainText('Nou');
    await panou.getByRole('button', { name: /Ana Postică/ }).click();
    await expect(panou).toBeHidden();
    await expect(page).toHaveURL(/#grup-prezente$/);
    await expect(page.getByRole('button', { name: 'Noutăți', exact: true })).toBeVisible();
  });
}

test('mai multe deodată vin ca un singur rezumat, care deschide lista', async ({ page, network }) => {
  let lista: Noutate[] = [veche];
  installAdminResponses(network, { admin_noutati: () => lista });
  await page.goto('/admin');
  await expect(page.getByRole('button', { name: 'Noutăți', exact: true })).toBeVisible();
  lista = [1, 2, 3, 4].map((n) => noutate({ id: `vot-nou-${n}`, nume: `Omul ${n}` }));
  await page.clock.runFor(15_000);
  const zona = page.getByRole('log', { name: 'Notificări' });
  await expect(zona.getByText('4 noutăți')).toBeVisible();
  await expect(zona.getByText('4 vin la antrenament')).toBeVisible();
  await zona.getByRole('button', { name: 'Vezi lista' }).click();
  await expect(page.getByRole('dialog', { name: 'Noutăți' }).getByText('Nou', { exact: true })).toHaveCount(4);
});

test('fără funcția din bază, adminul merge ca înainte, fără clopoțel', async ({ page, network }) => {
  installAdminResponses(network, {});
  network.use(rpcHandler('admin_noutati', () => HttpResponse.json({ code: 'PGRST202' }, { status: 404 })));
  await page.goto('/admin#grup-prezente');
  await expect(page.getByRole('heading', { name: 'Antrenamente', exact: true })).toBeVisible();
  await expect(page.locator('[data-css="admin-clopotel"]')).toHaveCount(0);
});
