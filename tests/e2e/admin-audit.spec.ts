import { SUPABASE } from '../../src/shared/lib/backend';
import { ZONE } from '../../src/features/admin/navigatie/adminNavigatie';
import { installAdminResponses } from '../support/admin';
import { continutEcran, raspunsuriEcrane } from '../support/adminEcrane';
import { expect, test } from '../support/playwright';

test.beforeEach(async ({ page, network, baseURL }) => {
  installAdminResponses(network, raspunsuriEcrane);
  await page.addInitScript(() => localStorage.setItem('runlift_admin_token', 'token-e2e'));
  await page.route((url) => url.origin !== baseURL && url.origin !== SUPABASE.url, (route) => route.abort());
});

for (const { width, height } of [{ width: 1280, height: 900 }, { width: 375, height: 812 }]) {
  test.describe(`Verificarea adminului la ${width}px`, () => {
    for (const zona of ZONE) {
      for (const fila of zona.file) {
        for (const ecran of fila.ecrane) {
          test(`#${ecran.cheie} afișează datele și marchează destinația`, async ({ page }) => {
            const erori: string[] = [];
            page.on('pageerror', (eroare) => erori.push(eroare.message));
            await page.setViewportSize({ width, height });
            await page.goto(`/admin#${ecran.cheie}`);

            const main = page.getByRole('main');
            await expect(main.getByRole('heading', { name: zona.eticheta, level: 1, exact: true })).toBeVisible();
            await expect(continutEcran[ecran.cheie](main)).toBeVisible();
            await expect(page).toHaveURL(new RegExp(`#${ecran.cheie}$`));

            const telefon = width === 375;
            // O zonă cu un singur ecran (Acum, Statistici) n-are rând de file pe telefon.
            const faraFile = zona.file.length === 1 && zona.file[0].ecrane.length === 1;
            const numeNavigatie = telefon && faraFile ? 'Zone'
              : telefon ? `Ecrane din ${zona.eticheta}` : 'Zone și ecrane';
            const navigatie = page.getByRole('navigation', { name: numeNavigatie, exact: true });
            await expect(navigatie.locator('[aria-current="page"]')).toHaveText(new RegExp(`^${fila.eticheta}`));
            if (fila.ecrane.length > 1) {
              const subfile = page.getByRole('navigation', { name: fila.eticheta, exact: true });
              await expect(subfile.getByRole('button', { name: ecran.eticheta, exact: true }))
                .toHaveAttribute('aria-current', 'page');
            }

            const latime = await page.evaluate(() => ({
              fereastra: document.documentElement.clientWidth,
              pagina: document.documentElement.scrollWidth,
            }));
            expect(latime.pagina, 'Derulare orizontală a paginii').toBeLessThanOrEqual(latime.fereastra);
            expect(erori, 'Erori JavaScript în timpul afișării').toEqual([]);
          });
        }
      }
    }
  });
}
