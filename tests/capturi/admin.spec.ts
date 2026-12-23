import { TOATE_ECRANELE } from '../../src/features/admin/navigatie/adminNavigatie';
import { SNAPSHOT_CONFIG } from '../../src/shared/content/eventConfig';
import { trialBrowserConfig, trialBrowserData } from '../support/builders/trialBrowser';
import { continutEcran, raspunsuriEcrane } from '../support/adminEcrane';
import { captureaza, type Cadru } from './captura';

const raspunsuri = {
  ...raspunsuriEcrane,
  // Ora verificării permisiunilor e altfel ora rulării.
  admin_trial_data: trialBrowserData(false, { ...trialBrowserConfig(), permissions_verified_at: '2026-10-07T08:00:00Z' }),
};
const editieNoua = SNAPSHOT_CONFIG.number + 1;

const CADRE: Cadru[] = [
  { nume: 'admin-autentificare', url: '/admin', gata: (p) => p.getByRole('heading', { name: 'Autentificare' }) },
  {
    nume: 'admin-autentificare-refuzata', url: '/admin', raspunsuri: { admin_login: null },
    pregateste: async (p) => {
      await p.locator('input[name="utilizator"]').fill('organizator');
      await p.locator('input[name="parola"]').fill('gresit');
      await p.getByRole('button', { name: 'Intră în cont' }).click();
    },
    gata: (p) => p.getByRole('alert'),
  },
  ...TOATE_ECRANELE.map(({ cheie }): Cadru => ({
    nume: `admin-${cheie}`, url: `/admin#${cheie}`, admin: true, raspunsuri,
    gata: (p) => continutEcran[cheie](p.getByRole('main')),
  })),
  {
    nume: 'admin-dialog-stergere', url: '/admin#participanti', admin: true, raspunsuri, fereastra: true,
    pregateste: (p) => p.getByTitle('Șterge înscrierea', { exact: true }).press('Enter'),
    gata: (p) => p.getByRole('alertdialog', { name: 'Ștergi înscrierea?' }),
  },
  {
    nume: 'admin-dialog-prezenta', url: '/admin#participanti', admin: true, raspunsuri, fereastra: true,
    pregateste: (p) => p.getByRole('button', { name: 'Prezență', exact: true }).click(),
    gata: (p) => p.getByRole('dialog', { name: 'Ana Rusu' }),
  },
  {
    nume: 'admin-dialog-editie-noua', url: '/admin#eveniment', admin: true, raspunsuri, fereastra: true,
    pregateste: (p) => p.getByRole('button', { name: `+ Ciornă pentru ediția ${editieNoua}` }).click(),
    gata: (p) => p.getByRole('dialog', { name: `Ediția ${editieNoua}` }),
  },
];

for (const cadru of CADRE) captureaza(cadru);
