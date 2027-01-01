import { test, expect } from '../support/playwright';
import { rpcResponse } from '../support/responses';
import { publicStats } from '../support/builders/public';

// Chromium fără cap ascunde barele de derulare. Aici trebuie să existe și să țină loc, ca pe Windows
// sau pe un Mac cu barele mereu la vedere. Opțiunea pornește alt browser, de aceea testul are fișierul lui.
test.use({ launchOptions: { ignoreDefaultArgs: ['--hide-scrollbars'] } });

test('fereastra de înscriere: bara de derulare nu o închide, fundalul, Escape și X da', async ({ page, network }) => {
  await page.addInitScript(() => { Date.now = () => new Date('2026-08-06T10:00:00+03:00').getTime(); });
  network.use(rpcResponse('public_stats', publicStats({ count: 0, waitlist: 0 })));
  await page.setViewportSize({ width: 1280, height: 600 });
  await page.goto('/?preview=landing');
  await page.addStyleTag({ content: '::-webkit-scrollbar { width: 16px; height: 16px; } ::-webkit-scrollbar-thumb { background: gray; }' });

  const fereastra = page.getByRole('dialog', { name: 'Înscriere' });
  const deschide = async () => {
    await page.getByRole('banner').getByRole('link', { name: 'Înscrie-te' }).click();
    await expect(fereastra).toBeVisible();
  };
  await deschide();

  const latimeBara = await fereastra.evaluate((el) => (el as HTMLElement).offsetWidth - el.clientWidth);
  expect(latimeBara).toBe(16);
  const derulat = () => fereastra.evaluate((el) => el.scrollTop);

  // O apăsare pe șină derulează lin, deci mișcarea mai ține după clic, iar un `scrollTo` pornit atunci
  // e călcat de ea. Așteptăm `scrollend`, cu ascultătorul pus înaintea acțiunii, ca să nu-l scăpăm.
  const panaSeOpreste = async (actiune: () => Promise<unknown>) => {
    const derulare = await fereastra.evaluateHandle((el) => ({
      oprita: new Promise<void>((gata) => el.addEventListener('scrollend', () => gata(), { once: true })),
    }));
    await actiune();
    await derulare.evaluate((d) => d.oprita);
  };

  // Omul apasă pe o fereastră pe care o vede. O apăsare pe bară în primele cadre după ce apare o
  // pierde chiar Chromium, oricât ar fi ținută, așa că așteptăm să se termine animațiile de intrare.
  await fereastra.evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished)));

  // Apăsare pe șina barei, sub cursorul ei: derulează o pagină.
  await panaSeOpreste(async () => {
    await page.mouse.click(1272, 560);
    await expect(fereastra).toBeVisible();
  });
  await expect.poll(derulat).toBeGreaterThan(0);

  // Tras de cursorul barei, care trebuie să fie întâi înapoi sus.
  await panaSeOpreste(() => fereastra.evaluate((el) => el.scrollTo(0, 0)));
  await expect.poll(derulat).toBe(0);
  await page.mouse.move(1272, 60);
  await page.mouse.down();
  await page.mouse.move(1272, 260, { steps: 5 });
  await page.mouse.up();
  await expect(fereastra).toBeVisible();
  await expect.poll(derulat).toBeGreaterThan(0);

  await page.mouse.click(40, 300);
  await expect(fereastra).toHaveCount(0);

  await deschide();
  await page.keyboard.press('Escape');
  await expect(fereastra).toHaveCount(0);

  await deschide();
  await fereastra.getByRole('button', { name: 'Închide' }).click();
  await expect(fereastra).toHaveCount(0);
});
