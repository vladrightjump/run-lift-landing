import { test, expect } from '../support/playwright';
import { installAdminResponses } from '../support/admin';
import type { Page } from '@playwright/test';
import type { NetworkFixture } from '@msw/playwright';
import { adminControlsData } from '../support/builders/admin';
import { dateGiveaway, participareGiveaway } from '../support/builders/giveaway';
import { trialBrowserData } from '../support/builders/trialBrowser';
import { TOATE_ECRANELE } from '../../src/features/admin/navigatie/adminNavigatie';

/**
 * Garda pentru limbajul comun al controalelor din admin (planul
 * `docs/plans/2026-10-07-1802-fix-admin-controale-unificate-plan.md`).
 *
 * Fiecare ecran își scria propriile reguli pentru câmpuri și butoane, iar
 * rezultatul se vedea abia în browser: margini de 1,43:1, calendare întunecate
 * pe tema luminoasă, câmpuri de clipuri fără niciun stil. Testul citește stilul
 * CALCULAT, nu clasa, ca o regulă de ecran mai specifică să nu poată trece
 * neobservată peste bază.
 *
 * Nu scrie nimic: toate RPC-urile Supabase sînt interceptate.
 */

/** Câte un rând în fiecare listă, ca acțiunile de pe rând să existe pe ecran. */
const RASPUNSURI = {
  ...adminControlsData(),
  admin_trial_data: trialBrowserData(false),
  admin_giveaway_date: dateGiveaway({ participari: [participareGiveaway()] }),
  admin_sala_birthdays_status: [{ member_id: 'ana', source: 'telegram' }],
  admin_sala_read_birthday: { day: 12, month: 2, source: 'telegram', enabled: false },
};

const cuRaspunsuri = (network: NetworkFixture) => installAdminResponses(network, RASPUNSURI);

const pregatite = new WeakSet<Page>();

/**
 * Deschide ecranul cu o încărcare completă. `goto('/admin#b')` după
 * `/admin#a` ar schimba doar fragmentul: aceeași pagină, `networkidle` gata
 * imediat, iar testul ar citi încă ecranul de dinainte și ar trece pe nedrept.
 */
const deschideAdminul = async (page: Page, network: NetworkFixture, ecran: string) => {
  if (!pregatite.has(page)) {
    pregatite.add(page);
    cuRaspunsuri(network);
    await page.addInitScript(() => localStorage.setItem('runlift_admin_token', 'token-e2e'));
  }
  await page.goto('about:blank');
  await page.goto(`/admin${ecran}`);
  await page.waitForLoadState('networkidle');
};

/** Ecranele cu câmpuri, din toate cele patru zone. */
const ECRANE = [
  '#eveniment',
  '#email',
  '#clipuri',
  '#antrenament',
  '#coming-soon',
  '#participanti',
  '#lansare',
  '#grup-membri',
  '#grup-prezente',
  '#grup-bot',
];

type Camp = {
  descriere: string;
  margine: string;
  inaltime: number;
  font: number;
  schema: string;
  repaus: boolean;
  compact: boolean;
  multilinie: boolean;
};

/**
 * Câmpurile vizibile ale adminului, cu stilul calculat. `jeton` întoarce
 * culoarea unui jeton Panoul în forma `rgb(...)` din `getComputedStyle`.
 */
const citesteCampurile = (page: Page) =>
  page.evaluate(() => {
    const vizibil = (el: Element) => {
      const r = el.getBoundingClientRect();
      return r.width > 2 && r.height > 2 && getComputedStyle(el).visibility !== 'hidden';
    };
    return [
      ...document.querySelectorAll(
        '[data-css~="admin-app"] input:not([type=checkbox]):not([type=radio]):not([type=hidden]):not([type=file]), [data-css~="admin-app"] select, [data-css~="admin-app"] textarea'
      ),
    ]
      .filter(vizibil)
      .map((el) => {
        const c = getComputedStyle(el);
        const camp = el as HTMLInputElement;
        return {
          descriere: `${el.tagName.toLowerCase()}[${camp.name || camp.type || ''}] în .${el.parentElement?.className.toString().split(' ')[0]}`,
          margine: c.borderTopColor,
          inaltime: el.getBoundingClientRect().height,
          font: parseFloat(c.fontSize),
          schema: c.colorScheme,
          repaus:
            !camp.disabled &&
            !camp.readOnly &&
            el.getAttribute('aria-invalid') !== 'true' &&
            !el.closest('.invalid, .atentie'),
          compact: !!el.closest('[data-css~="admin-ordonabila-pozitie"]'),
          multilinie: el.tagName === 'TEXTAREA',
        };
      });
  }) as Promise<Camp[]>;

const jeton = (page: Page, nume: string) =>
  page.evaluate((jetonCerut) => {
    const proba = document.createElement('i');
    proba.style.color = `var(${jetonCerut})`;
    // Tema stă pe rădăcina adminului și pe `<body>`, nu pe `<html class="admin-pagina">`:
    // o probă pusă direct în `<html>` ar citi culoarea implicită.
    (document.querySelector('[data-css~="admin-app"]') ?? document.body).appendChild(proba);
    const valoare = getComputedStyle(proba).color;
    proba.remove();
    return valoare;
  }, nume);

test.describe('câmpurile și listele, pe fiecare ecran', () => {
  for (const ecran of ECRANE) {
    test(`${ecran}: margine vizibilă, schemă luminoasă, înălțimea comună`, async ({ page, network }) => {
      await deschideAdminul(page, network, ecran);
      const campuri = await citesteCampurile(page);
      expect(campuri.length, `${ecran} n-a randat niciun câmp`).toBeGreaterThan(0);
      const control = await jeton(page, '--color-border-control');

      for (const camp of campuri) {
        expect(camp.schema, `${camp.descriere}: calendarul nativ s-ar deschide întunecat`).not.toContain('dark');
        if (camp.repaus) {
          expect(camp.margine, `${camp.descriere}: marginea nu e --color-border-control`).toBe(control);
        }
        if (!camp.multilinie) {
          const minim = camp.compact ? 36 : 44;
          expect(camp.inaltime, `${camp.descriere}: ${camp.inaltime}px, sub ${minim}`).toBeGreaterThanOrEqual(minim - 0.5);
        }
      }
    });
  }

  test('pe telefon, niciun câmp sub 16px, deci fără zoom la focus', async ({ page, network }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    for (const ecran of ['#email', '#clipuri', '#grup-bot', '#participanti']) {
      await deschideAdminul(page, network, ecran);
      const campuri = await citesteCampurile(page);
      if (ecran === '#clipuri') {
        expect(campuri.some((c) => c.compact), 'selectorul de poziție nu s-a randat').toBe(true);
      }
      for (const camp of campuri) {
        expect(camp.font, `${ecran} · ${camp.descriere}: ${camp.font}px`).toBeGreaterThanOrEqual(16);
      }
    }
  });
});

test.describe('stările unui câmp', () => {
  // Marcajul e cel din `src/features/admin/zones/evenimente/eventTab/primitive.tsx`: grupul primește
  // `invalid` când oricare câmp din el greșește, câmpul primește `invalid` sau
  // `atentie`. Doar câmpul greșit se înroșește, nu tot grupul.
  test('eroarea și atenția colorează doar câmpul lor', async ({ page, network }) => {
    await deschideAdminul(page, network, '#grup-bot');
    // Doar câmpurile cu un control de text: zilele sondajului sînt butoane.
    const CU_CONTROL = '[data-css~="admin-config-camp"]:has(input:not([type=checkbox]):not([type=radio]), select, textarea)';
    const campuri = page.locator('[data-css~="admin-config-grup"]').first().locator(CU_CONTROL);
    expect(await campuri.count(), 'grupul simulat are prea puține câmpuri').toBeGreaterThanOrEqual(3);
    await page.evaluate((selector) => {
      const grup = document.querySelector('[data-css~="admin-config-grup"]');
      const [gresit, atentie] = [...(grup?.querySelectorAll(selector) ?? [])];
      grup?.classList.add('invalid');
      gresit?.classList.add('invalid');
      atentie?.classList.add('atentie');
    }, CU_CONTROL);
    await page.mouse.move(0, 0);
    const control = (camp: number) => campuri.nth(camp).locator('input, select, textarea').first();
    await expect(control(0)).toHaveCSS('border-top-color', await jeton(page, '--color-danger'));
    await expect(control(1)).toHaveCSS('border-top-color', await jeton(page, '--color-graph-warn'));
    await expect(control(2), 'un câmp corect s-a înroșit odată cu grupul').toHaveCSS(
      'border-top-color',
      await jeton(page, '--color-border-control')
    );
  });
});

test.describe('focusul pe un câmp', () => {
  test('un singur indicator, iar câmpul nu se mișcă', async ({ page, network }) => {
    await deschideAdminul(page, network, '#email');
    const subiect = page.getByLabel('Subiect', { exact: true });
    const inainte = await subiect.boundingBox();
    await subiect.focus();
    const stil = await subiect.evaluate((el) => {
      const c = getComputedStyle(el);
      return { contur: c.outlineStyle, inel: c.boxShadow, transformare: c.transform };
    });
    expect(stil.contur, 'conturul global s-ar adăuga peste inel').toBe('none');
    expect(stil.inel).not.toBe('none');
    expect(stil.transformare).toBe('none');
    expect(await subiect.boundingBox()).toEqual(inainte);
  });
});

test.describe('autentificarea', () => {
  test('câmpurile sînt din aceeași familie, inclusiv parola afișată', async ({ page, network }) => {
    cuRaspunsuri(network);
    await page.goto('/admin');
    const utilizator = page.locator('input[name="utilizator"]');
    await expect(utilizator).toBeVisible();
    const control = await jeton(page, '--color-border-control');
    const intrare = await jeton(page, '--color-input');

    // Clicul pe „Arată" mergea pe `main` doar la a doua încercare: apăsarea
    // muta butonul sub cursor (vezi `translate` din `src/features/admin/components/RadacinaAdmin.module.css`).
    const arata = page.getByRole('button', { name: 'Arată' });
    await expect(arata).toHaveCSS('min-height', '36px');
    await arata.click();
    await expect(page.locator('input[name="parola"]')).toHaveAttribute('type', 'text');
    // Cursorul departe de câmpuri, ca hover-ul să nu schimbe marginea.
    await page.mouse.move(0, 0);
    const trimite = page.getByRole('button', { name: 'Intră în cont' });
    await expect(trimite).toHaveCSS('background-color', await jeton(page, '--color-ink'));
    await expect(trimite).toHaveCSS('min-height', '44px');
    for (const camp of [utilizator, page.locator('input[name="parola"]')]) {
      await expect(camp).toHaveCSS('border-top-color', control);
      await expect(camp).toHaveCSS('background-color', intrare);
      expect((await camp.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(43.5);
    }

    await utilizator.focus();
    expect(await utilizator.evaluate((el) => getComputedStyle(el).transform)).toBe('none');
  });

  test('o eroare înroșește marginea și rămâne roșie la focus', async ({ page, network }) => {
    cuRaspunsuri(network);
    await page.goto('/admin');
    await page.locator('input[name="utilizator"]').fill('vlad');
    await page.locator('input[name="parola"]').fill('gresit');
    await page.getByRole('button', { name: 'Intră în cont' }).click();
    await expect(page.getByRole('alert')).toBeVisible();

    const pericol = await jeton(page, '--color-danger');
    const utilizator = page.locator('input[name="utilizator"]');
    // `toHaveCSS` reîncearcă: marginea trece prin tranziție, nu se schimbă brusc.
    await expect(utilizator).toHaveCSS('border-top-color', pericol);
    await utilizator.hover();
    await expect(utilizator, 'hover-ul a ascuns eroarea').toHaveCSS('border-top-color', pericol);
    await utilizator.focus();
    await expect(utilizator, 'focusul a ascuns eroarea').toHaveCSS('border-top-color', pericol);
    await expect(utilizator).not.toHaveCSS('box-shadow', 'none');
  });
});

test.describe('butoanele', () => {
  test('acțiunile de pe rând au cel puțin 36px și se văd în repaus', async ({ page, network }) => {
    await deschideAdminul(page, network, '#participanti');
    const randuri = page.locator('[data-css~="admin-btn-delete"], [data-css~="admin-btn-promote"]');
    expect(await randuri.count(), 'lista simulată n-a randat acțiuni de rând').toBeGreaterThan(0);
    const fundal = await jeton(page, '--color-bg');
    for (const buton of await randuri.all()) {
      const stil = await buton.evaluate((el) => ({
        inaltime: el.getBoundingClientRect().height,
        margine: getComputedStyle(el).borderTopColor,
      }));
      expect(stil.inaltime).toBeGreaterThanOrEqual(35.5);
      expect(stil.margine, 'marginea se confundă cu fundalul').not.toBe(fundal);
    }
  });

  test('butoanele fără rol de pe rândurile clipurilor nu mai sînt native', async ({ page, network }) => {
    await deschideAdminul(page, network, '#clipuri');
    const randuri = page.locator('[data-css~="admin-table-actions"] > button:not([class])');
    expect(await randuri.count(), 'lista simulată n-a randat clipuri').toBeGreaterThan(0);
    const linie = await jeton(page, '--color-border');
    for (const buton of await randuri.all()) {
      await expect(buton).toHaveCSS('border-top-color', linie);
      expect((await buton.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(35.5);
    }
  });

  test('butonul principal are 44px pe fiecare ecran', async ({ page, network }) => {
    let vazute = 0;
    for (const ecran of ['#email', '#participanti', '#eveniment', '#antrenament', '#grup-bot']) {
      await deschideAdminul(page, network, ecran);
      for (const buton of await page.locator('[data-css~="admin-btn-accent"]:visible').all()) {
        if (await buton.evaluate((el) => !!el.closest('[data-css~="admin-config-mutare"]'))) continue;
        vazute++;
        const inaltime = await buton.evaluate((el) => el.getBoundingClientRect().height);
        expect(inaltime, `${ecran}: butonul principal are ${inaltime}px`).toBeGreaterThanOrEqual(43.5);
      }
    }
    expect(vazute).toBeGreaterThan(0);
  });

  test('starea dezactivat e aceeași pentru toate rolurile', async ({ page, network }) => {
    const fundaluri = new Set<string>();
    const roluri = new Set<string>();
    for (const ecran of ['#clipuri', '#antrenament', '#grup-membri', '#grup-bot', '#eveniment']) {
      await deschideAdminul(page, network, ecran);
      // Link-ul e text în rând, fără umplere: nu intră în comparație.
      for (const buton of await page.locator('[data-css*="admin-btn-"]:not([data-css~="admin-btn-link"]):disabled:visible').all()) {
        const stil = await buton.evaluate((el) => ({
          fundal: getComputedStyle(el).backgroundColor,
          opacitate: getComputedStyle(el).opacity,
          rol: [...(el.getAttribute('data-css') ?? '').split(' '), ...el.classList].find((c) => c.startsWith('admin-btn-')) ?? '',
        }));
        fundaluri.add(`${stil.fundal} / ${stil.opacitate}`);
        roluri.add(stil.rol);
      }
    }
    expect(roluri.size, `roluri dezactivate văzute: ${[...roluri].join(', ')}`).toBeGreaterThanOrEqual(2);
    expect([...fundaluri]).toHaveLength(1);
  });
});

const CONTROALE = 'button, summary, select, textarea, input:not([type=hidden], [type=file]), a[data-css*="admin-btn-"]';

for (const mobil of [false, true]) {
  test.describe(mobil ? 'admin la 375px, cu atingere' : 'admin la 1280px', () => {
    test.use({ viewport: { width: mobil ? 375 : 1280, height: 900 }, hasTouch: mobil });

    test('controalele din toate ecranele înregistrate', async ({ page, network }) => {
      test.setTimeout(60_000);
      for (const ecran of TOATE_ECRANELE) {
        await test.step(ecran.cheie, async () => {
          const fragment = `#${ecran.cheie}`;
          const campanie = ecran.cheie === 'giveaway-extragere' ? '?giveaway=gw-1' : '';
          await deschideAdminul(page, network, campanie + fragment);
          expect(new URL(page.url()).hash).toBe(fragment);

          const continut = page.getByRole('main');
          if (ecran.cheie === 'acum') {
            await expect(continut.getByRole('heading', { name: 'Acum', exact: true })).toBeVisible();
          } else {
            await expect(continut.getByText(ecran.descriere, { exact: true })).toBeVisible();
          }
          if (campanie) {
            await expect(continut.getByRole('button', { name: 'Extrage câștigătorul' })).toBeEnabled();
          }

          const controale = await page.locator('[data-css~="admin-app"]').locator(CONTROALE).evaluateAll((elemente) =>
            elemente.filter((el) => el.getClientRects().length > 0 && getComputedStyle(el).visibility === 'visible').map((el) => {
              const { width, height } = el.getBoundingClientRect();
              const alegere = el.matches('input:is([type=checkbox], [type=radio])');
              return {
                nume: el.getAttribute('data-css') || el.getAttribute('aria-label') || el.textContent?.trim().slice(0, 40) || el.tagName,
                width, height, alegere,
                camp: !alegere && el.matches('input, select, textarea'),
                // Un glisor n-are text, deci regula de mărime de pe telefon nu-l privește.
                text: el.matches('input:not([type=range]), select, textarea'),
                font: parseFloat(getComputedStyle(el).fontSize),
                compact: Boolean(el.closest('[data-css~="admin-ordonabila-pozitie"]')),
              };
            }));
          // Ecranele informative pot să nu aibă câmpuri. Navigarea rămâne prezentă.
          expect(controale.length).toBeGreaterThan(0);
          for (const control of controale) {
            if (control.alegere) {
              expect(control.width, control.nume).toBe(20);
              expect(control.height, control.nume).toBe(20);
            } else {
              const minim = control.camp && !control.compact ? 44 : 36;
              expect(control.height, control.nume).toBeGreaterThanOrEqual(minim - 0.5);
              if (mobil && control.camp && control.text) expect(control.font, control.nume).toBeGreaterThanOrEqual(16);
            }
          }
        });
      }
    });

    test('editorul de aniversări preia dimensiunile și rolurile comune', async ({ page, network }) => {
      await deschideAdminul(page, network, '#grup-membri');
      const membru = page.getByRole('listitem').filter({ has: page.getByText('Ana', { exact: true }) });
      const deschide = membru.getByRole('button', { name: 'Zi de naștere' });
      await deschide.click();
      const dialog = page.getByRole('dialog', { name: 'Zi de naștere: Ana' });
      const zi = dialog.getByLabel('Zi', { exact: true });
      const luna = dialog.getByLabel('Lună', { exact: true });
      await expect(zi).toHaveValue('12');
      await expect(luna).toHaveValue('2');
      for (const camp of [zi, luna]) {
        await expect(camp).toHaveCSS('height', '44px');
        await expect(camp).toHaveCSS('font-size', mobil ? '16px' : '14px');
      }
      const salveaza = dialog.getByRole('button', { name: 'Salvează' });
      await expect(salveaza).toBeDisabled();
      await expect(salveaza).toHaveCSS('background-color', await jeton(page, '--color-surface-strong'));
      if (mobil) {
        const latime = await zi.evaluate((el) => getComputedStyle(el).width);
        await expect(salveaza).toHaveCSS('width', latime);
      }
      await zi.fill('13');
      await expect(salveaza).toBeEnabled();
      await expect(salveaza).toHaveCSS('background-color', await jeton(page, '--color-ink'));
      await dialog.getByRole('button', { name: 'Renunță' }).click();
      await expect(dialog).toBeHidden();
      await expect(deschide).toBeFocused();
    });
  });
}

test.describe('alegeri și feedback', () => {
  test('confirmarea unei ștergeri folosește stilul adminului și întoarce focusul', async ({ page, network }) => {
    await deschideAdminul(page, network, '#participanti');
    const sterge = page.getByTitle('Șterge înscrierea', { exact: true });
    await sterge.press('Enter');
    const dialog = page.getByRole('alertdialog', { name: 'Ștergi înscrierea?' });
    const confirma = dialog.getByRole('button', { name: 'Da, șterge' });
    const anuleaza = dialog.getByRole('button', { name: 'Anulează' });
    await expect(dialog).toHaveCSS('background-color', await jeton(page, '--color-pop'));
    await expect(confirma).toHaveCSS('background-color', await jeton(page, '--color-danger-strong'));
    await expect(confirma).toHaveCSS('min-height', '44px');
    await expect(anuleaza).toHaveCSS('min-height', '44px');
    await expect(confirma).toBeFocused();
    await anuleaza.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(sterge).toBeFocused();
  });

  test('bifa și grupul radio răspund la tastatură și arată focusul', async ({ page, network }) => {
    await deschideAdminul(page, network, '#email');
    const grup = page.getByRole('group', { name: 'Cui trimiți' });
    const participanti = grup.getByRole('radio', { name: /^Participanți/ });
    const asteptare = grup.getByRole('radio', { name: /^Listă de așteptare/ });
    await expect(participanti).toBeChecked();
    await participanti.press('ArrowDown');
    await expect(asteptare).toBeChecked();
    await expect(asteptare).toBeFocused();
    const rand = asteptare.locator('..');
    await expect(rand).toHaveCSS('outline-width', '2px');
    await expect(rand).toHaveCSS('border-top-color', await jeton(page, '--color-ink'));
    await expect(asteptare).toHaveCSS('outline-style', 'none');

    await deschideAdminul(page, network, '#grup-bot');
    const bifa = page.getByRole('checkbox', { name: 'Reminder automat' });
    await expect(bifa).toBeChecked();
    await bifa.press('Space');
    await expect(bifa).not.toBeChecked();
    await expect(bifa).toHaveCSS('outline-width', '2px');
    await page.locator('label').filter({ hasText: 'Reminder automat' }).click();
    await expect(bifa).toBeChecked();
  });

  test('cu mișcare redusă, apăsarea e stabilă, iar linkul poate fi selectat', async ({ page, network }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await deschideAdminul(page, network, '#grup-bot');
    const zile = page.getByRole('group', { name: 'Zilele sondajului' });
    const marti = zile.getByRole('button', { name: 'Ma', exact: true });
    await marti.scrollIntoViewIfNeeded();
    await expect(marti).toHaveAttribute('aria-pressed', 'false');
    expect(await marti.evaluate((el) => Math.max(...getComputedStyle(el).transitionDuration.split(',').map(parseFloat))))
      .toBeLessThan(0.001);
    const initial = await marti.boundingBox();
    expect(initial).not.toBeNull();
    if (!initial) throw new Error('Butonul nu are coordonate');
    await page.mouse.move(initial.x + initial.width / 2, initial.y + initial.height / 2);
    await page.mouse.down();
    expect(await marti.boundingBox()).toEqual(initial);
    await page.mouse.up();
    await expect(marti).toHaveAttribute('aria-pressed', 'true');
    await expect(marti).toHaveCSS('background-color', await jeton(page, '--color-ink'));
    expect(await marti.boundingBox()).toEqual(initial);

    const link = page.getByRole('textbox', { name: 'Link de distribuit' });
    await expect(link).toHaveAttribute('readonly', '');
    await expect(link).toHaveCSS('background-color', await jeton(page, '--color-bg-deep'));
    await link.focus();
    await expect(link).toBeFocused();
    await link.selectText();
    expect(await link.evaluate((el: HTMLInputElement) => [el.selectionStart, el.selectionEnd])).toEqual([0, (await link.inputValue()).length]);
  });

  test('scena folosește aceeași scară și un focus lizibil pe fundal închis', async ({ page, network }) => {
    await deschideAdminul(page, network, '?giveaway=gw-1#giveaway-extragere');
    const extrage = page.getByRole('button', { name: 'Extrage câștigătorul' });
    await expect(extrage).toHaveCSS('min-height', '44px');
    await expect(extrage).toHaveCSS('background-color', await jeton(page, '--color-accent'));
    await page.keyboard.press('Tab');
    await expect(extrage).toBeFocused();
    await expect(extrage).toHaveCSS('outline-color', await jeton(page, '--color-accent'));
  });
});

test.describe('pagina publică', () => {
  // Valorile temei „linii" de pe site. Stratul adminului stă sub
  // `.admin-app`, deci formularul public trebuie să iasă identic. Fără
  // înălțimi: ele depind de metricile fontului pe fiecare sistem (pe Linux,
  // în CI, câmpul are 45 px, nu 46), iar culorile, fontul și raza sînt cele
  // pe care stratul adminului le-ar putea atinge.
  test('formularul de înscriere arată ca înainte', async ({ page, network }) => {
    await page.addInitScript(() => {
      const fix = new Date('2026-08-06T10:00:00+03:00').getTime();
      Date.now = () => fix;
    });
    installAdminResponses(network, { public_stats: { count: 0, participants: [], waitlist: 0 } });
    await page.goto('/inscriere');
    const camp = page.locator('form input[type="tel"]');
    await expect(camp).toBeVisible();
    const citeste = (selector: string) =>
      page.locator(selector).first().evaluate((el) => {
        const c = getComputedStyle(el);
        return {
          fundal: c.backgroundColor,
          margine: c.borderTopColor,
          font: c.fontSize,
          raza: c.borderRadius,
          schema: c.colorScheme,
        };
      });
    expect(await citeste('form input[type="tel"]')).toEqual({
      fundal: 'rgb(255, 255, 255)',
      margine: 'rgb(134, 140, 146)',
      font: '16px',
      raza: '12px',
      schema: 'light',
    });
    expect(await citeste('form button[type="submit"]')).toMatchObject({
      fundal: 'rgb(255, 78, 23)',
      font: '20px',
      raza: '999px',
    });
  });
});
