import { newEditorialBlock } from '../../src/shared/content/sitePages';
import { expect, test, type NetworkFixture } from '../support/playwright';
import { rpcResponse } from '../support/responses';
import { programDe } from '../support/builders/workouts';

const banner = {
  ...newEditorialBlock('banner', '00000000-0000-4000-8000-000000000001'),
  title: 'O dimineață în parc',
  body: 'Încălzire, alergare și cafea după antrenament.',
  label: 'Vezi prima vizită',
  href: '/despre-noi#prima-vizita',
};

test('pagina Antrenament păstrează programul real și respectă blocurile publicate', async ({ page, network }) => {
  network.use(rpcResponse('public_weekly_workouts', programDe(2)));
  mockPages(network, {
    training: [banner, { id: 'workout', kind: 'workout', visible: true }],
  });
  await page.goto('/antrenament#s1');
  await expect(page.getByRole('heading', { name: banner.title })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Titlu 1' })).toBeVisible();
  await expect(page.getByLabel(/Alege o săptămână/)).toHaveCount(0);

  mockPages(network, {
    training: [{ id: 'workout-program', kind: 'workout-program', visible: true }],
  });
  await page.goto('/antrenament');
  const selector = page.getByLabel(/Alege o săptămână/);
  await selector.selectOption('1');
  await expect(page.getByRole('heading', { name: 'Titlu 1' })).toBeVisible();
});

function mockPages(network: NetworkFixture, pages: unknown) {
  network.use(rpcResponse('public_homepage', { trial_first: true, pages }));
}

test('landing-ul public respectă ordinea, ascunderea și legăturile compoziției publicate', async ({ page, network }) => {
  mockPages(network, {
    event: [
      { id: 'participanti', kind: 'participants', visible: true },
      banner,
      { id: 'locatie', kind: 'venue', visible: true },
      { id: 'ascuns', kind: 'registration', visible: false },
    ],
  });
  await page.goto('/?preview=landing');

  await expect(page.getByRole('heading', { name: banner.title })).toBeVisible();
  const headings = page.getByRole('heading', { level: 2, name: /^(Cine vine|O dimineață în parc|Locația)$/ });
  await expect(headings).toHaveText(['Cine vine', banner.title, 'Locația']);
  await expect(page.getByRole('heading', { name: 'Formatul' })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Înscriere', exact: true })).toHaveCount(0);
  await expect(page.getByRole('link', { name: banner.label })).toHaveAttribute('href', banner.href);
  await expect(page.locator('#participanti').getByRole('link', { name: 'Înscrie-te' })).toHaveAttribute('href', '/inscriere');
  await expect(page.locator('[data-css~="e3-title-num"]')).toHaveText(['01', '02']);
});

test('varianta de cursă rămâne fixă și exclude blocurile editoriale ale ediției active', async ({ page, network }) => {
  mockPages(network, { event: [banner] });
  const homepage = page.waitForResponse(response => response.url().endsWith('/rpc/public_homepage'));
  await page.goto('/?preview=leaderboard');
  await homepage;

  await expect(page.getByRole('heading', { name: /^(Cine vine|Formatul|Locația)$/ })).toHaveText(['Cine vine', 'Formatul', 'Locația']);
  await expect(page.getByRole('heading', { name: banner.title })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Înscrie-te', exact: true })).toHaveCount(0);
});

test('paginile de așteptare și pre-lansare afișează compoziții independente', async ({ page, network }) => {
  const premiera = { ...banner, id: 'premiera', title: 'Pregătim ediția următoare' };
  const ascuns = { ...banner, id: 'banner-ascuns', visible: false, title: 'Un anunț ascuns' };
  mockPages(network, { event: [banner], launch: [premiera], waiting: [banner, ascuns] });
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/?preview=soon');
  const premieraHeading = page.getByRole('heading', { name: premiera.title });
  await expect(premieraHeading).toBeVisible();
  await expect(page.getByRole('heading', { name: banner.title })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Anunță-mă la lansarea cursei' })).toBeVisible();

  await page.goto('/?preview=next');
  await expect(page.getByRole('heading', { name: banner.title })).toBeVisible();
  await expect(premieraHeading).toHaveCount(0);
  await expect(page.getByRole('heading', { name: ascuns.title })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});

test('o compoziție invalidă revine la ordinea de rezervă, iar o compoziție goală rămâne goală', async ({ page, network }) => {
  mockPages(network, { event: [{ ...banner, href: 'javascript:alert(1)' }] });
  let homepage = page.waitForResponse(response => response.url().endsWith('/rpc/public_homepage'));
  await page.goto('/?preview=landing');
  await homepage;
  await expect(page.getByRole('heading', { name: 'Formatul' })).toBeVisible();
  await expect(page.getByRole('heading', { name: banner.title })).toHaveCount(0);

  mockPages(network, { event: [] });
  homepage = page.waitForResponse(response => response.url().endsWith('/rpc/public_homepage'));
  await page.reload();
  await homepage;
  await expect(page.getByRole('heading', { name: 'Formatul' })).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
});

test('nu afișează secțiuni în ordinea implicită înainte să primească o pagină publicată', async ({ page, network }) => {
  network.use(rpcResponse('public_homepage', { pages: { event: [banner] } }, { latencyMs: 750 }));
  await page.goto('/?preview=landing');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Formatul' })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: banner.title })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Formatul' })).toHaveCount(0);
});

test('blocurile animate păstrează conținutul disponibil cu mișcare redusă', async ({ page, network }) => {
  mockPages(network, { event: [{ ...banner, motion: 'slide' }] });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/?preview=landing');

  const eventHeading = page.getByRole('heading', { name: banner.title });
  await eventHeading.scrollIntoViewIfNeeded();
  const animated = page.locator('[data-page-block="banner"] [data-motion="slide"]');
  await expect(animated).toHaveAttribute('data-entered', 'true');
  await expect(animated).not.toHaveCSS('animation-name', 'none');

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(animated).toHaveCSS('animation-name', 'none');
  await expect(eventHeading).toBeVisible();
});
