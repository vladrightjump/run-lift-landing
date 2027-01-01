import { test, expect } from '../support/playwright';
import { installAdminResponses } from '../support/admin';
import type { Page } from '@playwright/test';
import type { NetworkFixture } from '@msw/playwright';
import { participant, logEntry } from '../support/builders/registrations';
import { adminNavigationData } from '../support/builders/admin';
import { workout } from '../support/builders/workouts';
import { SNAPSHOT_CONFIG } from '../../src/shared/content/eventConfig';

/**
 * Primul test de browser al backoffice-ului.
 *
 * Suita lui era numai unitară, iar comutarea între ecrane — exact ce a
 * introdus trecerea la „un ecran pe rând" — e clasa de regresie pe care
 * testele unitare n-o pot prinde structural: fragmentul din URL, istoricul
 * browserului și butonul „înapoi" nu există în jsdom așa cum există aici.
 *
 * Nu scrie nimic: toate RPC-urile Supabase sînt interceptate.
 */

/** Răspunsuri plauzibile, cât să se randeze fiecare ecran. */
const RASPUNSURI = adminNavigationData();

const deschideAdminul = async (page: Page, network: NetworkFixture, ecran = '', raspunsuri: Record<string, unknown> = RASPUNSURI) => {
  installAdminResponses(network, raspunsuri);
  // Tokenul sărit peste login: testul e despre navigare, nu despre autentificare.
  await page.addInitScript(() => {
    localStorage.setItem('runlift_admin_token', 'token-e2e');
  });
  await page.goto(`/admin${ecran}`);
};

test.describe('autentificarea', () => {
  test('fără sesiune se vede doar autentificarea și nu se cere nicio dată de admin', async ({ page, network }) => {
    installAdminResponses(network, {
      ...RASPUNSURI,
      admin_list_registrations: [participant({ id: 'r1', nume: 'Ana Popescu', email: 'ana@example.test', editie: SNAPSHOT_CONFIG.number })],
    });
    const cereri: string[] = [];
    page.on('request', (cerere) => {
      if (/\/rpc\/admin_/.test(cerere.url())) cereri.push(cerere.url());
    });
    await page.goto('/admin#participanti');
    await expect(page.getByRole('heading', { name: 'Autentificare' })).toBeVisible();
    await page.waitForLoadState('networkidle');

    await expect(page.getByRole('navigation', { name: 'Zone și ecrane' })).toHaveCount(0);
    await expect(page.getByText('Ana Popescu')).toHaveCount(0);
    expect(cereri).toEqual([]);
  });

  // Refuzul (`admin_login` → null) și eroarea lui sunt în `admin-controale.spec.ts`.
  test('datele bune deschid Acum', async ({ page, network }) => {
    installAdminResponses(network, { ...RASPUNSURI, admin_login: 'token-e2e' });
    await page.goto('/admin');
    await page.locator('input[name="utilizator"]').fill('vlad');
    await page.locator('input[name="parola"]').fill('corect');
    await page.getByRole('button', { name: 'Intră în cont' }).click();

    await expect(page.getByRole('heading', { name: 'Acum', exact: true })).toBeVisible();
  });
});

test.describe('navigarea între ecrane', () => {
  test('aterizarea e pe Acum, cu navigarea pe zone', async ({ page, network }) => {
    await deschideAdminul(page, network);

    await expect(page.getByRole('heading', { name: 'Acum', exact: true })).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Zone și ecrane' })).toBeVisible();
  });

  test('un ecran deschis din navigare schimbă și adresa', async ({ page, network }) => {
    await deschideAdminul(page, network);

    await page.getByRole('button', { name: /Clipuri/ }).click();

    await expect(page.getByRole('heading', { name: 'Clipuri de antrenament' })).toBeVisible();
    await expect(page).toHaveURL(/#clipuri$/);
  });

  test('„înapoi" se întoarce la ecranul anterior, fără să iasă din admin', async ({ page, network }) => {
    // Regresia pe care o păzește: fără fragment în URL, butonul „înapoi" scotea
    // din /admin cu totul — pierdeai tot contextul pentru că voiai un pas înapoi.
    await deschideAdminul(page, network);

    await page.getByRole('button', { name: /Clipuri/ }).click();
    await expect(page).toHaveURL(/#clipuri$/);

    await page.goBack();

    await expect(page).toHaveURL(/#acum$/);
    await expect(page.getByRole('heading', { name: 'Acum', exact: true })).toBeVisible();
    await page.goForward();
    await expect(page).toHaveURL(/#clipuri$/);
    await expect(page.getByRole('heading', { name: 'Clipuri de antrenament' })).toBeVisible();
  });

  test('un singur ecran e randat odată', async ({ page, network }) => {
    await deschideAdminul(page, network);

    await page.getByRole('navigation', { name: 'Zone și ecrane' }).getByRole('button', { name: 'Mesaje', exact: true }).click();
    await page.getByRole('button', { name: /Șabloane/ }).click();

    await expect(page.getByRole('heading', { name: 'Șabloane de email' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Acum', exact: true })).toHaveCount(0);
    await expect(page.getByRole('navigation', { name: 'Zone și ecrane' })).toBeVisible();
  });

  test('adresa deschide direct ecranul, deci se poate trimite prin link', async ({ page, network }) => {
    installAdminResponses(network, RASPUNSURI);
    await page.addInitScript(() => {
      localStorage.setItem('runlift_admin_token', 'token-e2e');
    });

    await page.goto('/admin#antrenament');

    await expect(page.getByRole('heading', { name: 'Program săptămânal' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Antrenamente', exact: true })).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Zone și ecrane' }).getByRole('button', { name: 'Program', exact: true })).toHaveAttribute('aria-current', 'page');
  });

  test('calea de întoarcere duce acasă de pe orice ecran', async ({ page, network }) => {
    await deschideAdminul(page, network);

    await page.getByRole('button', { name: /Clipuri/ }).click();
    await page.getByRole('navigation', { name: 'Zone și ecrane' }).getByRole('button', { name: /^Acum/ }).click();

    await expect(page.getByRole('heading', { name: 'Acum', exact: true })).toBeVisible();
  });

  test('saltul peste antet e primul control focusabil și duce la ecran', async ({ page, network }) => {
    // Antetul are faza, numărătoarea, alerta, comutatorul și ieșirea din cont
    // — cinci opriri înaintea treburii, pe fiecare ecran.
    await deschideAdminul(page, network);
    await expect(page).toHaveURL(/#acum$/);

    const sari = page.getByRole('button', { name: 'Sari la ecran' });

    // Primul din ordinea de tabulare: nimic focusabil nu-l precede în document.
    const esteprimul = await page.evaluate(() => {
      const focusabile = document.querySelectorAll<HTMLElement>(
        'a[href], button, input, select, textarea, [tabindex]:not([tabindex="-1"])'
      );
      return focusabile[0]?.textContent?.trim() === 'Sari la ecran';
    });
    expect(esteprimul).toBe(true);

    await sari.press('Enter');

    // Focusul e pe ecran, iar adresa NU s-a schimbat: fragmentul ține ecranul
    // curent, deci o ancoră „#ecran" ar fi trimis-o acasă.
    await expect(page.locator('main#ecran')).toBeFocused();
    await expect(page).toHaveURL(/#acum$/);
  });

  test('linkul vechi #desfasurare păstrează rezumatul ediției', async ({ page, network }) => {
    await deschideAdminul(page, network, '#desfasurare');
    await expect(page.getByLabel('Desfășurarea ediției')).toBeVisible();
    await expect(page).toHaveURL(/#desfasurare$/);
  });

  test('pe telefon, zonele și filele păstrează ultima destinație', async ({ page, network }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await deschideAdminul(page, network);
    const zone = page.getByRole('navigation', { name: 'Zone', exact: true });
    await zone.getByRole('button', { name: 'Site', exact: true }).click();
    await page.getByRole('navigation', { name: 'Ecrane din Site' }).getByRole('button', { name: 'Clipuri' }).click();
    await expect(page).toHaveURL(/#clipuri$/);
    await zone.getByRole('button', { name: /^Acum/ }).click();
    await expect(page.getByRole('heading', { name: 'Acum', exact: true })).toBeVisible();
    await zone.getByRole('button', { name: 'Site', exact: true }).click();
    await expect(page).toHaveURL(/#clipuri$/);
  });
});

test('programul pe faze se previzualizează, se publică și se redeschide', async ({ page, network }) => {
  const saptamani = [workout()];
  await deschideAdminul(page, network, '#antrenament', {
    ...RASPUNSURI,
    admin_list_weekly_workout: () => saptamani,
    admin_save_weekly_workout: (date: { p_titlu: string; p_corp: string; p_vizibil: boolean }) => {
      const rand = workout({
        id: 'w2', numar: 2, titlu: date.p_titlu, corp: date.p_corp, vizibil: date.p_vizibil,
      });
      saptamani.push(rand);
      return rand.id;
    },
    public_weekly_workouts: () => saptamani.filter(({ vizibil }) => vizibil).map(({ numar, titlu, corp }) => ({ numar, titlu, corp })),
  });

  await page.getByRole('button', { name: 'Bază aerobă' }).waitFor();
  await page.getByLabel('Titlu', { exact: true }).fill('Intervale și forță');
  await expect(page.getByRole('button', { name: 'Pe faze' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('textbox', { name: 'Încălzire', exact: true }).fill('10 min alergare ușoară');
  await page.getByRole('button', { name: 'Alergare', exact: true }).click();
  await page.getByRole('textbox', { name: 'Alergare', exact: true }).fill('Menține ritmul constant.');
  await page.getByRole('button', { name: 'Adaugă intervale' }).click();
  await expect(page.getByRole('button', { name: 'Inserează' })).toBeDisabled();
  await page.getByLabel('Repetări', { exact: true }).fill('6');
  await page.getByLabel('Distanță (m)').fill('400');
  await page.getByLabel('Pauză (s)').fill('60');
  await page.getByRole('button', { name: 'Inserează' }).click();
  await page.getByRole('button', { name: 'Forță', exact: true }).click();
  await page.getByRole('button', { name: 'Adaugă exercițiu' }).click();
  await page.getByLabel('Exercițiu', { exact: true }).fill('Genuflexiuni');
  await page.getByLabel('Serii', { exact: true }).fill('3');
  await page.getByLabel('Repetări', { exact: true }).fill('8');
  await page.getByRole('button', { name: 'Inserează' }).click();
  const deschidePrevizualizare = page.getByRole('button', { name: 'Previzualizează', exact: true });
  await deschidePrevizualizare.click();
  const previzualizare = page.getByRole('dialog', { name: 'Previzualizare sportiv' });
  await expect(previzualizare).toContainText('6 × 400 m · pauză 60 s');
  await expect(previzualizare).toContainText('Genuflexiuni · 3 × 8');
  const ecran = previzualizare.getByLabel('Cardul din previzualizare');
  await expect.poll(async () => (await ecran.boundingBox())?.width).toBeLessThanOrEqual(390);
  await previzualizare.getByRole('button', { name: 'Desktop' }).click();
  await expect.poll(async () => (await ecran.boundingBox())?.width).toBeGreaterThan(600);
  expect(saptamani).toHaveLength(1);
  await page.keyboard.press('Escape');
  await expect(deschidePrevizualizare).toBeFocused();

  await page.getByRole('button', { name: 'Publică', exact: true }).click();
  await page.getByRole('button', { name: 'Intervale și forță' }).click();
  await page.getByRole('button', { name: 'Alergare', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Alergare', exact: true })).toHaveValue('Menține ritmul constant.\n6 × 400 m · pauză 60 s');
  await page.goto('/antrenament#s2');
  await expect(page.getByRole('heading', { name: 'Intervale și forță' })).toBeVisible();
  await expect(page.getByText(/Genuflexiuni · 3 × 8/)).toBeVisible();
});

test('programul încape pe telefon și păstrează schița la refuzul schimbării filei', async ({ page, network }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await deschideAdminul(page, network, '#antrenament');
  const file = page.getByRole('navigation', { name: 'Ecrane din Antrenamente' });
  await expect(file.getByRole('button', { name: 'Program' })).toHaveAttribute('aria-current', 'page');
  await page.getByRole('button', { name: 'Pe faze' }).click();
  await page.getByRole('button', { name: 'Alergare', exact: true }).click();
  await page.getByRole('textbox', { name: 'Alergare', exact: true }).fill('6 × 400 m, cu 60 s pauză');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);

  const previzualizeaza = page.getByRole('button', { name: 'Previzualizează ciorna' });
  await previzualizeaza.click();
  const dialog = page.getByRole('dialog', { name: 'Previzualizare sportiv' });
  await expect(dialog).toContainText('6 × 400 m, cu 60 s pauză');
  await expect(dialog.getByRole('button', { name: 'Desktop' })).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(previzualizeaza).toBeFocused();

  page.once('dialog', (intrebare) => intrebare.dismiss());
  await file.getByRole('button', { name: 'Feedback' }).click();
  await expect(page).toHaveURL(/#antrenament$/);
  await expect(page.getByRole('textbox', { name: 'Alergare', exact: true })).toHaveValue('6 × 400 m, cu 60 s pauză');

  page.once('dialog', (intrebare) => intrebare.accept());
  await file.getByRole('button', { name: 'Feedback' }).click();
  await expect(page).toHaveURL(/#grup-feedback$/);
});

test('ecranul Participanți arată înscrișii și lista de așteptare a ediției', async ({ page, network }) => {
  const editie = SNAPSHOT_CONFIG.number;
  await deschideAdminul(page, network, '#participanti', {
    ...RASPUNSURI,
    admin_list_registrations: [
      participant({ id: 'r1', nume: 'Ana Popescu', email: 'ana@example.test', editie }),
      participant({ id: 'r2', nume: 'Ion Ceban', email: 'ion@example.test', editie }),
    ],
    admin_list_waitlist: [
      { id: 'w1', created_at: '2026-08-20T10:00:00Z', nume: 'Maria Lungu', telefon: '069000001', email: 'maria@example.test', editie },
    ],
  });
  const ecran = page.getByRole('main');
  for (const text of ['Ana Popescu', 'ana@example.test', 'Ion Ceban', 'ion@example.test', 'Maria Lungu']) {
    await expect(ecran.getByText(text).filter({ visible: true }).first()).toBeVisible();
  }
});

test.describe('dialogul de prezență', () => {
  // Grupul radio e primul control: după o alegere, oprirea lui de Tab e
  // varianta aleasă, nu prima, iar Shift+Tab trebuie să rămână în dialog.
  for (const alegere of ['A venit', 'N-a venit']) {
    test(`focusul rămâne în dialog după ce e ales „${alegere}"`, async ({ page, network }) => {
      await deschideAdminul(page, network, '#participanti', {
        ...RASPUNSURI,
        admin_list_registrations: [participant({ id: 'r1', nume: 'Ana Popescu', email: 'ana@example.test', editie: SNAPSHOT_CONFIG.number, prezent: alegere === 'A venit' })],
      });
      const declansator = page.getByRole('button', { name: 'Prezență', exact: true });
      await declansator.click();
      const dialog = page.getByRole('dialog', { name: 'Ana Popescu' });
      const radio = dialog.getByRole('radio', { name: alegere, exact: true });
      await expect(radio).toBeFocused();
      await radio.check();
      await radio.press('Shift+Tab');
      await expect(dialog.getByRole('button', { name: 'Salvează' })).toBeFocused();
      await page.keyboard.press('Tab');
      await expect(radio).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(dialog).toHaveCount(0);
      await expect(declansator).toBeFocused();
    });
  }
});

test.describe('dialogul de ediție nouă', () => {
  test('Tab trece prin segmentele datei, nu sare la ora', async ({ page, network }) => {
    // Capcana de focus ia Tab-ul doar la margini. Dacă l-ar lua pe fiecare,
    // de pe lună ai sări direct la oră și ziua n-ar mai avea cum fi atinsă.
    const nou = SNAPSHOT_CONFIG.number + 1;
    await deschideAdminul(page, network, '#eveniment', {
      ...RASPUNSURI,
      admin_get_event_config: [{
        id: 'publicat', editie: SNAPSHOT_CONFIG.number, config: SNAPSHOT_CONFIG, status: 'published',
        created_at: '2026-01-01T00:00:00Z', published_at: '2026-01-01T00:00:00Z',
      }],
    });
    await page.getByRole('button', { name: `+ Ciornă pentru ediția ${nou}` }).click();
    const dialog = page.getByRole('dialog', { name: `Ediția ${nou}` });
    const data = dialog.getByLabel('Data cursei');
    await expect(data).toBeFocused();
    // Trei segmente (lună, zi, an): două Tab-uri rămân în câmp, al treilea iese
    // la oră. Butonul calendarului e doar pentru mouse și deget.
    for (let i = 0; i < 2; i++) {
      await page.keyboard.press('Tab');
      await expect(data).toBeFocused();
    }
    await page.keyboard.press('Tab');
    await expect(dialog.getByLabel('Ora startului')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
  });
});

test.describe('Acum și arhiva', () => {
  test('arhiva nu contaminează cifrele, alertele sau destinațiile de pe Acum', async ({ page, network }) => {
    const curenta = SNAPSHOT_CONFIG.number;
    const arhiva = curenta - 1;
    await page.clock.setFixedTime(new Date(Date.parse(`${SNAPSHOT_CONFIG.start}${SNAPSHOT_CONFIG.tz}`) - 86_400_000));
    await deschideAdminul(page, network, '', {
      ...RASPUNSURI,
      admin_list_editions: [
        { editie: curenta, participanti: 1, asteptare: 0, lansare: 0, prima: null, ultima: null, este_curenta: true },
        { editie: arhiva, participanti: 2, asteptare: 1, lansare: 0, prima: null, ultima: null, este_curenta: false },
      ],
      admin_list_registrations: ({ p_editie }: { p_editie: number }) => p_editie === curenta
        ? [participant({ id: 'c', nume: 'Participant curent', email: 'curent@example.test', editie: curenta })]
        : [participant({ id: 'a', nume: 'Participant arhivă', email: 'arhiva@example.test', editie: arhiva }), participant({ id: 'b', nume: 'Alt participant arhivă', email: 'b@example.test', editie: arhiva })],
      admin_list_waitlist: ({ p_editie }: { p_editie: number }) => p_editie === curenta ? [] : [participant({ id: 'w', nume: 'Așteptare arhivă', email: 'w@example.test', editie: arhiva })],
      admin_list_email_log: ({ p_editie }: { p_editie: number }) => p_editie === curenta ? [] : [logEntry({ id: 'e', email: 'arhiva@example.test', subiect: 'Confirmare', status: 'esuat', editie: arhiva })],
    });
    const sina = page.getByRole('navigation', { name: 'Zone și ecrane' });
    const card = page.getByRole('region', { name: new RegExp(`Ediția ${curenta} ·`) });
    await expect(card).toContainText(`1 din ${SNAPSHOT_CONFIG.slots.total} înscriși`);
    await card.getByRole('button', { name: 'Participanți' }).click();
    await page.getByLabel('Ediția', { exact: true }).selectOption(String(arhiva));
    await expect(page.getByText('Participant arhivă', { exact: true })).toBeVisible();
    await expect(sina.getByRole('button', { name: /^Acum/ })).toHaveText('Acum');
    await sina.getByRole('button', { name: /^Acum/ }).click();
    await expect(card).toContainText(`1 din ${SNAPSHOT_CONFIG.slots.total} înscriși`);
    await expect(page.getByText('1 email nelivrat')).toHaveCount(0);
    await expect(card).not.toContainText('în așteptare');
    // Navigarea obișnuită în Evenimente păstrează selecția arhivei.
    await sina.getByRole('button', { name: /^Participanți/ }).click();
    await expect(page.getByLabel('Ediția', { exact: true })).toHaveValue(String(arhiva));
    await page.goBack();
    await expect(card).toContainText(`1 din ${SNAPSHOT_CONFIG.slots.total} înscriși`);
    // Acțiunea explicită din card deschide participanții ediției curente.
    await card.getByRole('button', { name: 'Participanți' }).click();
    await expect(page.getByLabel('Ediția', { exact: true })).toHaveValue(String(curenta));
    await expect(page.getByText('Participant curent', { exact: true })).toBeVisible();
  });
});
