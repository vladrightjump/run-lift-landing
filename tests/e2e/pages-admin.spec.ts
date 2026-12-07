import { HttpResponse } from 'msw';
import { newEditorialBlock, type PageBlock, type PageDocument, type PageId } from '../../src/shared/content/sitePages';
import { installAdminResponses } from '../support/admin';
import { rpcHandler } from '../support/handlers';
import { test, expect, type NetworkFixture } from '../support/playwright';

type Write = { p_token: string; p_page: PageId; p_revision: number; p_blocks: PageBlock[]; p_publish: boolean };

function mockDocuments(network: NetworkFixture, supplied: Partial<Record<PageId, PageDocument>> = {}) {
  const empty = { revision: 0, draft: null, published: null, published_at: null };
  const docs: Record<PageId, PageDocument> = { event: empty, launch: empty, waiting: empty, ...supplied };
  const writes: Write[] = [];
  installAdminResponses(network, {
    admin_read_site_page: ({ p_page }: { p_page: PageId }) => docs[p_page],
    public_homepage: () => ({
      pages: Object.fromEntries(Object.entries(docs).flatMap(([id, doc]) =>
        doc.published ? [[id, doc.published.filter(block => block.visible)]] : [])),
    }),
  });
  network.use(rpcHandler('admin_write_site_page', async ({ request }) => {
    const write = await request.json() as Write;
    writes.push(write);
    const prior = docs[write.p_page];
    if (prior.revision !== write.p_revision) return HttpResponse.json({ message: 'page_conflict' }, { status: 409 });
    const updated = {
      revision: prior.revision + 1,
      draft: write.p_blocks,
      published: write.p_publish ? write.p_blocks : prior.published,
      published_at: write.p_publish ? '2026-12-06T12:00:00Z' : prior.published_at,
    };
    docs[write.p_page] = updated;
    return HttpResponse.json(updated);
  }));
  return { docs, writes };
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('runlift_admin_token', 'token-e2e'));
});

test('compune, previzualizează, salvează și publică blocuri din Site → Pagini', async ({ page, network }) => {
  const baseline: PageBlock[] = [
    { id: 'format', kind: 'format', visible: true },
    { id: 'venue', kind: 'venue', visible: true },
  ];
  const { docs, writes } = mockDocuments(network, {
    event: { revision: 1, draft: baseline, published: baseline, published_at: '2026-12-01T12:00:00Z' },
  });
  const title = 'Alergăm împreună duminică';
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/admin#acum');
  const nav = page.getByRole('navigation', { name: 'Zone și ecrane' });
  await nav.getByRole('button', { name: 'Site', exact: true }).click();
  await expect(nav.getByRole('button', { name: 'Pagini', exact: true })).toHaveAttribute('aria-current', 'page');
  await expect(page).toHaveURL(/#pagini$/);

  const outline = page.getByRole('list', { name: 'Blocurile paginii' });
  const preview = page.getByRole('region', { name: 'Previzualizare', exact: true });
  const inspector = page.getByRole('region', { name: 'Setările blocului' });
  await expect(outline.getByRole('listitem')).toHaveCount(2);
  await page.getByRole('button', { name: 'Adaugă bloc' }).click();
  await page.getByRole('dialog', { name: 'Adaugă un bloc' }).getByRole('button', { name: /^Banner/ }).click();
  await expect(page.getByRole('button', { name: 'Publică', exact: true })).toBeDisabled();
  await inspector.getByRole('textbox', { name: 'Titlu', exact: true }).fill(title);
  await inspector.getByRole('textbox', { name: 'Text (opțional)', exact: true }).fill('O ieșire de grup în parc.');
  await inspector.getByRole('radio', { name: 'Afiș pe imagine', exact: true }).check();
  await inspector.getByRole('radio', { name: 'Forță', exact: true }).check();
  await inspector.getByLabel('Animație la derulare').selectOption('slide');
  await inspector.getByRole('textbox', { name: 'Textul butonului' }).fill('Vezi antrenamentul');
  await inspector.getByRole('textbox', { name: 'Linkul butonului' }).fill('/antrenament');

  const banner = preview.locator('[data-page-block="banner"]');
  await expect(banner.getByRole('heading', { name: title })).toBeVisible();
  await expect(banner.locator('[data-layout]')).toHaveAttribute('data-layout', 'poster');
  await expect(banner.locator('[data-motion]')).toHaveAttribute('data-motion', 'slide');
  await expect(banner.locator('img')).toHaveAttribute('src', '/landing/lift.webp');
  await inspector.getByRole('button', { name: 'Mută mai sus' }).press('Enter');
  await expect(outline.getByRole('listitem').first()).toContainText(title);
  await expect(inspector.getByRole('button', { name: 'Mută mai sus' })).toBeDisabled();

  await inspector.getByRole('button', { name: 'Ascunde', exact: true }).click();
  await expect(outline.getByRole('listitem').first()).toContainText('Ascuns');
  await expect(banner).toHaveCount(0);
  await inspector.getByRole('button', { name: 'Afișează', exact: true }).click();
  await expect(banner).toBeVisible();
  await outline.getByRole('button', { name: /^Locație/ }).click();
  await inspector.getByRole('button', { name: 'Elimină' }).click();
  await expect(outline.getByRole('listitem')).toHaveCount(2);
  await expect(outline.getByRole('button', { name: /^Locație/ })).toHaveCount(0);

  await page.getByRole('button', { name: 'Previzualizează', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: /^Previzualizare/ });
  const device = dialog.getByTestId('pages-preview-device');
  const deviceWidth = () => device.evaluate(element => element.getBoundingClientRect().width);
  await expect(dialog.getByRole('heading', { name: title })).toBeVisible();
  await expect.poll(deviceWidth).toBeGreaterThan(600);
  await dialog.getByRole('button', { name: 'Telefon', exact: true }).click();
  await expect.poll(deviceWidth).toBeLessThanOrEqual(390);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  expect(writes).toHaveLength(0);

  await page.getByRole('button', { name: 'Salvează ciorna' }).click();
  await expect(page.getByText('Ciornă salvată', { exact: true })).toBeVisible();
  expect(writes).toHaveLength(1);
  expect(writes[0]).toMatchObject({ p_token: 'token-e2e', p_page: 'event', p_revision: 1, p_publish: false });
  expect(writes[0].p_blocks.map(block => block.kind)).toEqual(['banner', 'format']);
  expect(docs.event.published).toEqual(baseline);
  await page.goto('/?preview=landing');
  await expect(page.getByRole('heading', { name: 'Locația', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: title })).toHaveCount(0);

  await page.goto('/admin#pagini');
  await expect(outline.getByRole('listitem').first()).toContainText(title);
  await expect(page.getByText('Ciornă salvată', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Publică', exact: true }).click();
  const confirmation = page.getByRole('alertdialog', { name: 'Publică pagina?' });
  await expect(confirmation).toBeVisible();
  expect(writes).toHaveLength(1);
  await confirmation.getByRole('button', { name: 'Confirmă publicarea' }).click();
  await expect(page.getByText('Publicată', { exact: true })).toBeVisible();
  expect(writes).toHaveLength(2);
  expect(writes[1]).toMatchObject({ p_revision: 2, p_blocks: writes[0].p_blocks, p_publish: true });
  await page.goto('/?preview=landing');
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Vezi antrenamentul' })).toHaveAttribute('href', '/antrenament');
  await expect(page.getByRole('heading', { name: 'Locația', exact: true })).toHaveCount(0);
});

test('pe telefon păstrează ciorna locală la conflicte până la reîncărcarea confirmată', async ({ page, network }) => {
  const block = { ...newEditorialBlock('copy', '00000000-0000-4000-8000-000000000002'), title: 'Textul inițial' };
  const { docs, writes } = mockDocuments(network, {
    waiting: { revision: 2, draft: [block], published: [block], published_at: '2026-12-01T12:00:00Z' },
  });
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/admin#pagini');
  const picker = page.getByRole('combobox', { name: 'Pagină', exact: true });
  await picker.selectOption('waiting');
  await page.getByRole('list', { name: 'Blocurile paginii' }).getByRole('button', { name: /Textul inițial/ }).press('Enter');
  const inspector = page.getByRole('region', { name: 'Setările blocului' });
  await expect(inspector).toBeFocused();
  const title = inspector.getByRole('textbox', { name: 'Titlu', exact: true });
  await title.fill('Textul local');

  page.once('dialog', dialog => dialog.dismiss());
  await picker.selectOption('launch');
  await expect(picker).toHaveValue('waiting');
  await expect(title).toHaveValue('Textul local');

  const remote = { ...block, title: 'Salvat în cealaltă sesiune' };
  docs.waiting = { ...docs.waiting, revision: 3, draft: [remote] };
  await page.getByRole('button', { name: 'Salvează ciorna' }).click();
  await expect(page.getByRole('alert')).toContainText('Pagina a fost salvată în altă sesiune.');
  await expect(title).toHaveValue('Textul local');
  await expect(page.getByRole('button', { name: 'Salvează ciorna' })).toBeDisabled();
  expect(writes).toHaveLength(1);
  expect(writes[0]).toMatchObject({ p_page: 'waiting', p_revision: 2, p_publish: false });
  expect(docs.waiting.published).toEqual([block]);

  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Reîncarcă pagina' }).click();
  await expect(title).toHaveValue(remote.title);
  await expect(page.getByRole('alert')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});
