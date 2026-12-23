import type { Locator } from '@playwright/test';
import { SUPABASE } from '../../src/shared/lib/backend';
import { SNAPSHOT_CONFIG } from '../../src/shared/content/eventConfig';
import { ZONE, type EcranRegistru } from '../../src/features/admin/navigatie/adminNavigatie';
import { installAdminResponses } from '../support/admin';
import { adminControlsData } from '../support/builders/admin';
import { configRow } from '../support/builders/config';
import { dateFeedback } from '../support/builders/feedback';
import { dateGiveaway, participareGiveaway } from '../support/builders/giveaway';
import { obiectiv, omCuObiective } from '../support/builders/member';
import { logEntry } from '../support/builders/registrations';
import { comandaSala } from '../support/builders/sala';
import { salaBrowser, salaBrowserResponses } from '../support/builders/salaBrowser';
import { trialBrowserData } from '../support/builders/trialBrowser';
import { workout } from '../support/builders/workouts';
import { expect, test } from '../support/playwright';

const sugestie = 'Aș vrea o sesiune de tehnică în parc.';
const moment = new Date('2026-10-07T09:00:00Z');
const sala = {
  ...salaBrowser(moment),
  necunoscuti: [{
    telegram_user_id: 909001, username: 'alergator_nou', first_name: 'Dan', last_name: null,
    created_at: moment.toISOString(),
  }],
  comenzi: [comandaSala()],
};
const editie = SNAPSHOT_CONFIG.number;
const raspunsuri = {
  ...salaBrowserResponses(sala),
  ...adminControlsData(),
  admin_sala_date: sala,
  admin_list_weekly_workout: [workout({ titlu: 'Forță și tempo' })],
  admin_get_event_config: [configRow({ editie })],
  admin_list_email_log: [logEntry({
    id: 'trimis', subiect: 'Confirmare înscriere Run + Lift', email: 'ana@exemplu.md', editie,
  })],
  admin_list_email_templates: [{
    cheie: 'confirmare', subiect: 'Confirmă înscrierea', text_email: 'Continuă aici: {{link}}',
    actualizat_la: moment.toISOString(),
  }],
  admin_list_launch_notifications: [{
    id: 'abonat', nume: 'Dima', prenume: 'Andrei', telefon: '069000004', email: 'abonat@exemplu.md',
    created_at: moment.toISOString(), editie, sursa: 'lansare', confirmat_la: null,
  }],
  admin_giveaway_date: dateGiveaway({ participari: [participareGiveaway({ nume: 'Andrei Dima' })] }),
  admin_trial_data: trialBrowserData(false),
  admin_goals: [omCuObiective([obiectiv('g1', 'Primii 5 km fără pauză')])],
  admin_sala_feedback_dashboard: dateFeedback({
    total: 1, feelings: [1, 0, 0, 0], topics: [0, 0, 1, 0, 0, 0], comment_count: 1,
    comments: [{ comment: sugestie, submitted_on: '2026-10-06' }],
  }),
};

const textVizibil = (text: string | RegExp) => (ecran: Locator) =>
  ecran.getByText(text, { exact: typeof text === 'string' }).filter({ visible: true }).first();

const continut: Record<EcranRegistru['cheie'], (ecran: Locator) => Locator> = {
  acum: (ecran) => ecran.getByRole('heading', { name: /după sondaj/ }),
  'grup-prezente': textVizibil(/Parcul Dumitru Râșcanu/),
  antrenament: textVizibil('Forță și tempo'),
  'grup-analiza': (ecran) => ecran.getByRole('heading', { name: 'Fiecare antrenament' }),
  statistici: (ecran) => ecran.getByRole('heading', { name: 'Recordurile' }),
  conturi: textVizibil('Niciun cont găsit.'),
  'grup-membri': textVizibil('@alergator_nou'),
  'grup-donatii': textVizibil('Maria Ionescu · 1234'),
  'grup-obiective': textVizibil('Primii 5 km fără pauză'),
  'grup-feedback': textVizibil(sugestie),
  'grup-probe': (ecran) => ecran.getByRole('button', { name: /Ana Rusu/ }),
  'grup-bot': (ecran) => ecran.getByRole('heading', { name: 'Ultimele comenzi' }),
  'grup-ghid': (ecran) => ecran.getByRole('heading', { name: 'Ce face automat' }),
  desfasurare: (ecran) => ecran.getByLabel('Desfășurarea ediției'),
  participanti: textVizibil('ana@exemplu.md'),
  email: (ecran) => ecran.getByRole('heading', { name: 'Destinatari' }),
  livrare: textVizibil('Confirmare înscriere Run + Lift'),
  sabloane: (ecran) => ecran.getByRole('heading', { name: 'Confirmare înscriere (double opt-in)' }),
  eveniment: (ecran) => ecran.getByRole('button', { name: `Editează ediția ${editie}` }),
  lansare: textVizibil('abonat@exemplu.md'),
  clipuri: textVizibil('Marți seara, în parc'),
  pagini: (ecran) => ecran.getByRole('button', { name: 'Adaugă bloc' }),
  'coming-soon': (ecran) => ecran.getByRole('heading', { name: 'Coming Soon' }),
  giveaway: textVizibil('Andrei Dima'),
  'giveaway-extragere': (ecran) => ecran.getByRole('heading', { name: /Extragerea giveaway-ului/ }),
};

test.beforeEach(async ({ page, network, baseURL }) => {
  installAdminResponses(network, raspunsuri);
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
            await expect(continut[ecran.cheie](main)).toBeVisible();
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
