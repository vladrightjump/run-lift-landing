import { obiectiv, omCuObiective } from '../support/builders/member';
import { test, expect } from '../support/playwright';
import { HttpResponse } from 'msw';
import { rpcHandler } from '../support/handlers';
import { deschideAdminul } from '../support/sala';
import { salaBrowser } from '../support/builders/salaBrowser';
import { comandaSala } from '../support/builders/sala';
import type { Locator, Page } from '@playwright/test';

/**
 * Grupul din parc în backoffice, în browser: cardul de pe pornire, ecranele și
 * scrierile care pleacă spre server.
 *
 * Nu scrie nimic: toate RPC-urile Supabase sînt interceptate, iar scrierile se
 * înregistrează ca să se verifice CE s-ar fi cerut serverului.
 */

const SALA = salaBrowser();

test('profilul unui nou venit ajută la asociere și rămâne accesibil după legarea contului', async ({ page, network }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await deschideAdminul(page, network, '#grup-membri');
  const idTelegram = 3300;
  const membruId = 'm4';
  const profil = { full_name: 'Dan Fără Cont', birth_date: '2000-02-29', training_goal: 'Alerg 5 km fără pauză' };
  const cont = { telegram_user_id: idTelegram, username: 'dan_fixture', first_name: 'Dan', last_name: null, created_at: '2026-11-01T09:00:00Z' };
  let legat = false;
  let citiriProfil = 0;
  network.use(
    rpcHandler('admin_sala_date', () => HttpResponse.json({
      ...SALA, necunoscuti: legat ? [] : [cont], membri: SALA.membri.map(m => legat && m.id === membruId
        ? { ...m, telegram_user_id: idTelegram, telegram_membership: 'in_group' } : m),
    })),
    rpcHandler('admin_sala_onboarding_profile', async ({ request }) => {
      expect(await request.json()).toEqual({ p_token: 'token-e2e', p_telegram_id: idTelegram });
      citiriProfil += 1;
      return HttpResponse.json(profil);
    }),
    rpcHandler('admin_sala_leaga_cont', async ({ request }) => {
      expect(await request.json()).toEqual({ p_token: 'token-e2e', p_telegram_id: idTelegram, p_membru: membruId });
      legat = true;
      return HttpResponse.json(null);
    }),
    rpcHandler('admin_sala_feedback_profile', async ({ request }) => {
      expect(await request.json()).toEqual({ p_token: 'token-e2e', p_member_id: membruId });
      return HttpResponse.json({ display_name: 'Dan', ...profil });
    }),
    rpcHandler('admin_goals', () => HttpResponse.json([omCuObiective([obiectiv('g', profil.training_goal)], { member_id: membruId })])),
  );
  await page.reload();
  const nelegate = page.getByRole('region', { name: /Conturi de Telegram nelegate/ });
  const contNou = nelegate.getByRole('listitem').filter({ hasText: 'ID Telegram 3300' });
  await expect(contNou).toBeVisible();
  expect(citiriProfil).toBe(0);
  await contNou.getByRole('button', { name: 'Profil Telegram' }).click();
  await expect(contNou.getByText(profil.training_goal)).toBeVisible();
  await expect(contNou.locator('time')).toHaveAttribute('datetime', profil.birth_date);
  await contNou.getByRole('button', { name: 'Selectează fișa lui Dan Fără Cont' }).click();
  await expect(contNou.getByRole('combobox')).toHaveValue(membruId);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  expect(legat).toBe(false);
  await contNou.getByRole('button', { name: 'Leagă', exact: true }).click();
  await expect(nelegate).toHaveCount(0);

  await page.getByRole('button', { name: 'Profil pentru Dan Fără Cont' }).click();
  const profilDeschis = page.getByRole('dialog', { name: 'Profil membru' });
  await expect(profilDeschis.getByText(profil.training_goal)).toBeVisible();
  await expect(profilDeschis.locator(`time[datetime="${profil.birth_date}"]`)).toBeVisible();
});

test.describe('grupul din parc', () => {
  for (const [buton, filtru, nume] of [
    [/^1\s*vin$/, 'Vin', 'Ana Rusu'],
    [/^1\s*nu pot$/, 'Nu vin', 'Ion Ceban'],
    [/^2\s*fără răspuns$/, 'Fără răspuns', 'Maria Lungu'],
  ] as const) {
    test(`Acum deschide prezențele cu filtrul ${filtru}`, async ({ page, network }) => {
      await deschideAdminul(page, network);
      const card = page.getByRole('region', { name: /după sondaj/ });
      await card.getByRole('button', { name: buton }).click();
      await expect(page).toHaveURL(/#grup-prezente$/);
      const urmator = page.locator("section[data-css~='admin-sala-urmator']");
      const filtre = urmator.getByRole('group', { name: 'Filtrează răspunsurile' });
      await expect(filtre.getByRole('button', { name: filtru, exact: true })).toHaveAttribute('aria-pressed', 'true');
      await expect(urmator.getByText(nume, { exact: true })).toBeVisible();
      for (const alt of ['Ana Rusu', 'Ion Ceban', 'Maria Lungu'].filter((n) => n !== nume)) {
        await expect(urmator.getByText(alt, { exact: true })).toHaveCount(0);
      }
      await filtre.getByRole('button', { name: 'Toți', exact: true }).click();
      for (const n of ['Ana Rusu', 'Ion Ceban', 'Maria Lungu']) {
        await expect(urmator.getByText(n, { exact: true })).toBeVisible();
      }
    });
  }

  test('scoaterea unui membru obișnuit trimite cererea, după confirmare', async ({ page, network }) => {
    const scrieri = await deschideAdminul(page, network, '#grup-membri');
    await page.getByRole('button', { name: 'Scoate-l pe Ion Ceban din grup' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Scoate din grup' }).click();
    await expect.poll(() => scrieri.find((s) => s.rpc === 'admin_sala_scoate_din_grup')?.corp).toEqual({
      p_token: 'token-e2e',
      p_membru: 'm1',
    });
  });

  test('setările botului se salvează cu textul sondajului', async ({ page, network }) => {
    const scrieri = await deschideAdminul(page, network, '#grup-bot');
    await page.getByLabel('Titlu').fill('Alergăm mâine!');
    await page.getByRole('button', { name: 'Salvează setările' }).click();
    await expect
      .poll(() => (scrieri.find((s) => s.rpc === 'admin_sala_salveaza_config')?.corp.p_config as Record<string, unknown>)?.poll_title)
      .toBe('Alergăm mâine!');
  });
});

test.describe('grupul din parc, pe telefon', () => {
  test.use({ viewport: { width: 375, height: 812 } });

  // Fiecare ecran se verifică DUPĂ ce și-a randat datele: `main` e vizibil încă din
  // starea „Se încarcă…", când nu e nimic care să poată ieși din pagină. Butonul
  // numit e cel principal al ecranului și trebuie să rămână apăsabil pe telefon.
  const ecrane: [string, (p: Page) => Locator, (p: Page) => Locator][] = [
    ['#grup-prezente', (p) => p.getByText('Antrenamentul următor', { exact: true }), (p) => p.getByRole('button', { name: 'Anulează antrenamentul' })],
    ['#grup-membri', (p) => p.getByRole('heading', { name: 'Membrii' }), (p) => p.getByRole('button', { name: 'Editează' }).first()],
    ['#grup-analiza', (p) => p.getByRole('heading', { name: 'Fiecare antrenament' }), (p) => p.getByRole('button', { name: 'Istoric' }).first()],
    ['#grup-bot', (p) => p.getByText('Textul sondajului', { exact: true }), (p) => p.getByRole('button', { name: 'Trimite sondajul acum' })],
  ];

  for (const [ecran, gata, principal] of ecrane) {
    test(`${ecran}: fără scroll orizontal la 375px, cu butonul principal apăsabil`, async ({ page, network }) => {
      await deschideAdminul(page, network, ecran);
      await expect(gata(page)).toBeVisible();
      const lat = await page.evaluate(() => document.documentElement.scrollWidth);
      expect(lat).toBeLessThanOrEqual(375);
      const cutie = await principal(page).boundingBox();
      expect(cutie?.height ?? 0).toBeGreaterThanOrEqual(32);
      expect((cutie?.x ?? 0) + (cutie?.width ?? 0)).toBeLessThanOrEqual(375);
    });
  }

  test('cronologia sondajului deschis arată voturile și schimbările în ordine pe telefon', async ({ page, network }) => {
    await deschideAdminul(page, network, '#acum');
    network.use(rpcHandler('admin_sala_voturi', () => HttpResponse.json({
      posted_at: '2026-11-20T09:00:00Z',
      votes: [
        { member_id: 'm0', name: 'Ana Rusu', response: 'yes', at: '2026-11-20T09:02:00Z' },
        { member_id: 'm1', name: 'Ion Ceban', response: 'no', at: '2026-11-20T09:04:00Z' },
        { member_id: 'm0', name: 'Ana Rusu', response: 'no', at: '2026-11-20T09:10:00Z' },
      ],
    })));
    await page.goto('/admin#grup-prezente');
    const voturi = page.getByRole('list', { name: 'Voturi în ordine cronologică' }).getByRole('listitem');
    await expect(voturi).toHaveText([
      /11:02.*Ana Rusu · Vin/, /11:04.*Ion Ceban · Nu vin/, /11:10.*Ana Rusu · Vin → Nu vin/,
    ]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  });

  test('#acum: fără scroll orizontal la 375px, cu cardul antrenamentului', async ({ page, network }) => {
    await deschideAdminul(page, network, '#acum');
    await expect(page.getByRole('region', { name: /după sondaj/ })).toBeVisible();
    const lat = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(lat).toBeLessThanOrEqual(375);
  });

  test('pe „Prezențe", cine n-are Telegram se marchează de mână, cu butonul apăsabil', async ({ page, network }) => {
    const scrieri = await deschideAdminul(page, network, '#grup-prezente');
    const urmator = page.locator("section[data-css~='admin-sala-urmator']");
    await urmator.getByLabel('Fără sondaj (fără Telegram sau în pauză)').selectOption({ label: 'Dan Fără Cont' });
    const marcheaza = urmator.getByRole('button', { name: 'Marchează că vine' });
    const cutie = await marcheaza.boundingBox();
    expect(cutie?.height ?? 0).toBeGreaterThanOrEqual(32);
    expect((cutie?.x ?? 0) + (cutie?.width ?? 0)).toBeLessThanOrEqual(375);
    await marcheaza.click();
    await expect
      .poll(() => scrieri.find((s) => s.rpc === 'admin_sala_set_prezenta')?.corp)
      .toEqual({ p_token: expect.any(String), p_sesiune: 's2', p_membru: 'm4', p_raspuns: 'yes' });
  });

  test('pe „Prezențe", butoanele de marcare rămân apăsabile', async ({ page, network }) => {
    await deschideAdminul(page, network, '#grup-prezente');
    const vine = page.getByRole('group', { name: /Prezența lui Maria Lungu/ }).first().getByRole('button', { name: 'Vine' });
    await expect(vine).toBeVisible();
    const cutie = await vine.boundingBox();
    expect(cutie?.height ?? 0).toBeGreaterThanOrEqual(32);
  });
});

for (const width of [1280, 375]) {
  test(`apartenența reală, filtrele și reverificarea funcționează la ${width}px`, async ({ page, network }) => {
    await page.setViewportSize({ width, height: 900 });
    const scrieri = await deschideAdminul(page, network, '#grup-membri', { ...SALA,
      membri: SALA.membri.map((m) => m.id === 'm1' ? { ...m, telegram_membership: 'left' } : m),
      necunoscuti: [7001, 7002].map(telegram_user_id => ({
        telegram_user_id, username: null, first_name: null, last_name: null, created_at: '2026-11-24',
      })),
    });
    await expect(page.getByRole('combobox', { description: 'ID Telegram 7001' })).toBeVisible();
    await expect(page.getByRole('combobox', { description: 'ID Telegram 7002' })).toBeVisible();
    const membri = page.getByRole('region', { name: 'Membrii', exact: true });
    await expect(membri.getByText('Ana Rusu', { exact: true })).toBeVisible();
    await expect(membri.getByText('Ion Ceban', { exact: true })).toHaveCount(0);
    const filtre = page.getByRole('group', { name: 'Apartenență Telegram' });
    await filtre.getByRole('button', { name: /^Arhivă/ }).click();
    await expect(membri.getByText('Ion Ceban', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Scoate din grup: E deja ieșit.' })).toBeDisabled();
    await filtre.getByRole('button', { name: /^Neverificați/ }).click();
    await expect(membri.getByText('Dan Fără Cont', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Verifică apartenența' }).click();
    await expect.poll(() => scrieri.filter((s) => s.rpc === 'admin_sala_verifica_membri').length).toBe(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}

for (const width of [1280, 375]) {
  test('administratorul poate corecta o zi de naștere la ' + width + 'px', async ({ page, network }) => {
    await page.setViewportSize({ width, height: 900 });
    await deschideAdminul(page, network, '', SALA);
    let solicitare: unknown;
    let sursa = 'telegram';
    network.use(
      rpcHandler('admin_sala_birthdays_status', () => HttpResponse.json([{ member_id: 'm1', source: sursa }])),
      rpcHandler('admin_sala_read_birthday', () => HttpResponse.json({ day: 12, month: 2, source: 'telegram', enabled: false })),
      rpcHandler('admin_sala_set_birthday', async ({ request }) => {
        solicitare = await request.json();
        sursa = 'manual';
        return HttpResponse.json({ day: 29, month: 2, source: 'manual', enabled: false });
      }),
    );
    await page.goto('/admin#grup-membri');
    const membrii = page.getByRole('region', { name: 'Membrii', exact: true });
    const membru = membrii.getByRole('listitem').filter({ hasText: 'Ion Ceban' });
    const filtru = membrii.getByRole('combobox', { name: 'Zi de naștere' });
    await expect(membru.getByText('Zi de naștere: Din Telegram')).toBeVisible();
    await filtru.selectOption('fara-data');
    await expect(membru).toHaveCount(0);
    await expect(membrii.getByText('Zi de naștere: Fără dată').first()).toBeVisible();
    await filtru.selectOption('toate');
    await membru.getByRole('button', { name: 'Zi de naștere' }).click();
    const dialog = page.getByRole('dialog', { name: 'Zi de naștere: Ion Ceban' });
    await expect(dialog.getByText(/Urările în grup sunt oprite/)).toBeVisible();
    await expect(dialog.getByLabel('Zi', { exact: true })).toHaveValue('12');
    await dialog.getByLabel('Zi', { exact: true }).fill('29');
    const cutie = await dialog.boundingBox();
    expect((cutie?.x ?? 0) + (cutie?.width ?? 0)).toBeLessThanOrEqual(width);
    await dialog.getByRole('button', { name: 'Salvează' }).click();
    await expect.poll(() => solicitare).toEqual({
      p_token: 'token-e2e', p_membru: 'm1', p_telegram_id: 1001, p_day: 29, p_month: 2,
    });
    await expect(dialog).toHaveCount(0);
    await expect(membru.getByText('Zi de naștere: Introdusă manual')).toBeVisible();
    await filtru.selectOption('telegram');
    await expect(membru).toHaveCount(0);
    await filtru.selectOption('manual');
    await expect(membru).toBeVisible();
  });
}

for (const width of [1280, 375]) {
  test(`verificarea unei avertizări persistă după reload și păstrează jurnalul la ${width}px`, async ({ page, network }) => {
    await page.setViewportSize({ width, height: 900 });
    const scrieri = await deschideAdminul(page, network, '#acum');
    const command = comandaSala({ id: 'check-1', action: 'kick_member', member_id: 'm1', status: 'failed', result: 'Persoana este blocată în Telegram.', created_at: new Date().toISOString(), processed_at: new Date().toISOString(), reviewed_at: null as string | null });
    network.use(
      rpcHandler('admin_sala_date', () => HttpResponse.json({ ...SALA, azi: new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Chisinau' }).format(new Date()), comenzi: [command], scoateri: [command] })),
      rpcHandler('admin_sala_marcheaza_verificat', async ({ request }) => {
        expect(await request.json()).toEqual({ p_token: 'token-e2e', p_comanda: 'check-1' });
        command.reviewed_at = new Date().toISOString();
        return HttpResponse.json(null);
      }),
    );
    await page.reload();
    await page.getByRole('button', { name: 'Marchează ca verificat' }).click();
    await expect(page.getByRole('button', { name: 'Marchează ca verificat' })).toHaveCount(0);
    await page.reload();
    await expect(page.getByRole('heading', { name: 'De rezolvat' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Marchează ca verificat' })).toHaveCount(0);
    await page.goto('/admin#grup-bot');
    await expect(page.getByText(/verificat de admin/)).toBeVisible();
    await expect(page.getByText(/Persoana este blocată în Telegram/)).toBeVisible();
    expect(scrieri).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}
