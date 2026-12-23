import { HttpResponse } from 'msw';
import { META } from '../../src/shared/content/meta';
import { newEditorialBlock, type PageBlock, type PageDocument, type PageId } from '../../src/shared/content/sitePages';
import { installAdminResponses } from '../support/admin';
import { rpcHandler } from '../support/handlers';
import { programDe } from '../support/builders/workouts';
import { test, expect, type NetworkFixture } from '../support/playwright';

type Write = { p_token: string; p_page: PageId; p_revision: number; p_blocks: PageBlock[]; p_publish: boolean };

function mockDocuments(network: NetworkFixture, supplied: Partial<Record<PageId, PageDocument>> = {}) {
  const empty = { revision: 0, draft: null, published: null, published_at: null };
  const docs: Record<PageId, PageDocument> = { group: empty, about: empty, training: empty, event: empty,
    launch: empty, waiting: empty, online: empty, ...supplied };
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
  const picker = page.getByRole('combobox', { name: 'Pagină', exact: true });
  await picker.selectOption('event');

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
  await picker.selectOption('event');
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

test('face grupul homepage și restaurează cardul de antrenament într-o ciornă separată', async ({ page, network }) => {
  let homepageMode = 'race';
  const { docs, writes } = mockDocuments(network);
  network.use(
    rpcHandler('admin_read_site_page', async ({ request }) => {
      const { p_page } = await request.json() as { p_page: PageId };
      return HttpResponse.json({ ...docs[p_page], homepage_mode: homepageMode });
    }),
    rpcHandler('admin_set_homepage_mode', async ({ request }) => {
      const { p_mode } = await request.json() as { p_mode: string };
      homepageMode = p_mode;
      return HttpResponse.json(null);
    }),
    rpcHandler('public_homepage', () => HttpResponse.json({
      homepage_mode: homepageMode, pages: { group: docs.group.published },
    })),
    rpcHandler('public_weekly_workouts', () => HttpResponse.json(programDe(2))),
  );
  await page.goto('/admin#pagini');
  const landing = page.getByRole('combobox', { name: 'Pagina principală a site-ului' });
  await expect(landing).toHaveValue('race');
  await landing.selectOption('community');
  await page.getByRole('button', { name: 'Aplică pagina principală' }).click();
  await expect(page.getByText('Activă acum · Grupul de antrenament')).toBeVisible();
  expect(writes).toHaveLength(0);

  const outline = page.getByRole('list', { name: 'Blocurile paginii' });
  await outline.getByRole('button', { name: /Cardul antrenamentului/ }).click();
  await page.getByRole('button', { name: 'Elimină', exact: true }).click();
  await expect(outline.getByRole('button', { name: /Cardul antrenamentului/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Publică', exact: true }).click();
  await page.getByRole('button', { name: 'Confirmă publicarea' }).click();
  await expect(page.getByText('Publicată', { exact: true })).toBeVisible();

  await page.goto('/');
  await expect(page.getByRole('heading', { name: /Alergăm și facem forță împreună/ })).toBeVisible();
  await expect(page).toHaveTitle(META.title);
  for (const width of [1280, 375]) {
    await page.setViewportSize({ width, height: 850 });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  await page.setViewportSize({ width: 1280, height: 850 });
  await expect(page.getByRole('link', { name: /Antrenamentul săptămânii 2/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Anunță-mă la lansarea cursei/ })).toHaveCount(0);

  await page.goto('/admin#pagini');
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Refă structura implicită' }).click();
  await expect(outline.getByRole('button', { name: /Cardul antrenamentului/ })).toBeVisible();
  await page.getByRole('button', { name: 'Salvează ciorna', exact: true }).click();
  await expect(page.getByText('Ciornă salvată', { exact: true })).toBeVisible();
  expect(docs.group.draft?.some(block => block.kind === 'training-card')).toBe(true);
  expect(docs.group.published?.some(block => block.kind === 'training-card')).toBe(false);
});

test('editează povestea și publică o ordine nouă pe Despre noi', async ({ page, network }) => {
  mockDocuments(network);
  await page.goto('/admin#pagini');
  await page.getByRole('combobox', { name: 'Pagină', exact: true }).selectOption('about');
  const editor = page.getByRole('region', { name: 'Setările blocului' });
  await editor.getByRole('textbox', { name: 'Titlu', exact: true }).fill('Cum a început grupul');
  await editor.getByRole('textbox', { name: 'Text', exact: true }).fill('Ne întâlnim marțea și joia.');
  await editor.getByRole('button', { name: 'Mută mai jos' }).click();
  await page.getByRole('button', { name: 'Publică', exact: true }).click();
  await page.getByRole('button', { name: 'Confirmă publicarea' }).click();
  await expect(page.getByText('Publicată', { exact: true })).toBeVisible();
  await page.goto('/despre-noi');
  await expect(page.getByRole('heading', { level: 2, name: /^(Comunitatea|Cum a început grupul)$/ }))
    .toHaveText(['Comunitatea', 'Cum a început grupul']);
  await expect(page.getByText('Ne întâlnim marțea și joia.')).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Pe această pagină' }).getByRole('link').first()).toHaveText('Comunitatea');
});

test('publică setările Run + Lift și scoate sau readuce fotografii în carusel', async ({ page, network }) => {
  mockDocuments(network);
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
  await page.goto('/admin#pagini');
  await page.getByRole('combobox', { name: 'Pagină', exact: true }).selectOption('group-settings');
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
  await page.goto('/admin#pagini');
  await page.getByRole('combobox', { name: 'Pagină', exact: true }).selectOption('group-settings');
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

test('salvează programul online în ciornă și afișează vitrina doar după publicare', async ({ page, network }) => {
  mockDocuments(network);
  const publicUrl = '/?preview=group#antrenamente-online';
  const program = 'Forță pentru alergători';
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/admin#pagini');
  const picker = page.getByRole('combobox', { name: 'Pagină', exact: true });
  await picker.selectOption('online');
  await expect(page.getByText('Ascunsă pe site')).toBeVisible();
  await page.getByRole('button', { name: 'Adaugă program' }).click();
  const inspector = page.getByRole('region', { name: 'Setările blocului' });
  await inspector.getByLabel('Numele programului').fill(program);
  await inspector.getByLabel('Descriere').fill('Patru săptămâni de antrenament.');
  await inspector.getByLabel('Preț afișat').fill('450 MDL');
  const publish = page.getByRole('button', { name: 'Publică', exact: true });
  await expect(publish).toBeDisabled();
  await inspector.getByLabel('Link de plată').fill('https://checkout.example.com/forta');
  await expect(page.getByRole('heading', { name: program })).toBeVisible();
  await page.getByRole('button', { name: 'Salvează ciorna' }).click();
  await expect(page.getByText('Ciornă salvată')).toBeVisible();

  await page.goto(publicUrl);
  await expect(page.getByRole('heading', { name: 'Noi suntem Run + Lift' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Antrenamente online' })).toHaveCount(0);
  await page.goto('/admin#pagini');
  await picker.selectOption('online');
  await publish.click();
  await page.getByRole('button', { name: 'Confirmă publicarea' }).click();
  await expect(page.getByText('Vizibilă pe site')).toBeVisible();

  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(publicUrl);
  const catalog = page.getByRole('region', { name: 'Antrenamente online' });
  await expect(catalog.getByRole('heading', { name: program })).toBeVisible();
  await expect(catalog.getByRole('link', { name: `Cumpără programul ${program}` }))
    .toHaveAttribute('href', 'https://checkout.example.com/forta');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});
