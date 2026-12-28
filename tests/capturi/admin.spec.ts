import { TOATE_ECRANELE } from '../../src/features/admin/navigatie/adminNavigatie';
import { trialBrowserConfig, trialBrowserData } from '../support/builders/trialBrowser';
import { continutEcran, raspunsuriEcrane } from '../support/adminEcrane';
import { EDITIA_DE_TEST } from '../support/builders/editiaDeTest';
import { antrenamenteRegulate, member } from '../support/builders/member';
import { captureaza, type Cadru } from './captura';

const raspunsuri = {
  ...raspunsuriEcrane,
  // Ora verificării permisiunilor e altfel ora rulării.
  admin_trial_data: trialBrowserData(false, { ...trialBrowserConfig(), permissions_verified_at: '2026-10-07T08:00:00Z' }),
};
const invitatii = {
  ...raspunsuri,
  admin_accounts: [{ ...member, completed: 0, can_delegate: true }],
  admin_organizer: ({ p_action }: { p_action: string }) => p_action === 'invites'
    ? [{ email: 'invitat@gmail.com', expires_at: '2026-10-21T09:00:00Z' }]
    : [{ username: 'organizator', self: true, google: true }],
};
const cuRealizari = {
  ...raspunsuri,
  admin_sala_date: {
    ...raspunsuriEcrane.admin_sala_date,
    antrenamente: antrenamenteRegulate.map(({ date }) => ({ id: date, session_date: date, starts_at: '06:30', location: 'Parc', status: 'done', poll_sent: true })).reverse(),
    raspunsuri: antrenamenteRegulate.filter((z) => z.came).map(({ date }) => ({ session_id: date, member_id: 'm0', response: 'yes', is_first_training: false, responded_at: `${date}T03:00:00Z` })),
  },
};
const editieNoua = EDITIA_DE_TEST.number + 1;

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
  {
    nume: 'admin-parola-uitata', url: '/admin',
    pregateste: (p) => p.getByRole('button', { name: 'Ai uitat parola?' }).click(),
    gata: (p) => p.getByRole('heading', { name: 'Parolă nouă' }),
  },
  ...TOATE_ECRANELE.map(({ cheie }): Cadru => ({
    nume: `admin-${cheie}`, url: `/admin#${cheie}`, admin: true, raspunsuri,
    gata: (p) => continutEcran[cheie](p.getByRole('main')),
  })),
  {
    nume: 'admin-mesaj-nou', url: '/admin#grup-mesaje', admin: true, raspunsuri,
    pregateste: async (p) => {
      await p.getByRole('button', { name: 'Mesaj nou' }).click();
      await p.getByRole('checkbox', { name: /Ana Popescu/ }).check();
    },
    gata: (p) => p.getByRole('textbox', { name: 'Mesajul' }),
  },
  {
    nume: 'admin-conturi-invitatie', url: '/admin#conturi', admin: true, raspunsuri: invitatii,
    gata: (p) => p.getByText('invitat@gmail.com'),
  },
  {
    nume: 'admin-dialog-invitatie', url: '/admin#conturi', admin: true, raspunsuri: invitatii, fereastra: true,
    pregateste: (p) => p.getByRole('button', { name: 'Invită un administrator' }).click(),
    gata: (p) => p.getByRole('dialog', { name: 'Invită un administrator' }),
  },
  {
    nume: 'admin-dialog-legare', url: '/admin#oameni', admin: true, raspunsuri, fereastra: true,
    pregateste: (p) => p.getByRole('button', { name: 'Leagă Elena Vieru' }).click(),
    gata: (p) => p.getByRole('dialog', { name: 'Cine e Elena Vieru?' }),
  },
  {
    nume: 'admin-dialog-nastere', url: '/admin#oameni', admin: true, raspunsuri, fereastra: true,
    pregateste: (p) => p.getByRole('button', { name: 'Zi de naștere Elena Vieru' }).click(),
    gata: (p) => p.getByRole('dialog', { name: 'Zi de naștere: Elena Vieru' }),
  },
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
  {
    nume: 'admin-calendar', url: '/admin#grup-prezente', admin: true, raspunsuri, fereastra: true,
    pregateste: (p) => p.getByLabel('Anulează o zi').press('F4'),
    gata: (p) => p.getByRole('dialog', { name: 'Alege data' }),
  },
  {
    nume: 'admin-calendar-si-ceas', url: '/admin#coming-soon', admin: true, raspunsuri, fereastra: true,
    pregateste: (p) => p.getByLabel('Se anunță ediția').press('F4'),
    gata: (p) => p.getByRole('dialog', { name: 'Alege data și ora' }),
  },
  {
    nume: 'admin-ceas', url: '/admin#grup-bot', admin: true, raspunsuri, fereastra: true,
    pregateste: (p) => p.getByLabel('Ora sondajului').press('F4'),
    gata: (p) => p.getByRole('dialog', { name: 'Alege ora' }),
  },
  {
    nume: 'admin-regula-realizare', url: '/admin#grup-realizari', admin: true, raspunsuri: cuRealizari,
    // Pragul de 10 mutat la 15: bara de jos spune ce dispare din conturi.
    pregateste: async (p) => {
      await p.getByRole('button', { name: 'Schimbă: 10 antrenamente' }).click();
      await p.getByLabel('La câte antrenamente').fill('15');
    },
    gata: (p) => p.getByRole('group', { name: 'Cum arată felicitarea' }),
  },
  {
    nume: 'admin-dialog-profil-membru', url: '/admin#grup-membri', admin: true, raspunsuri: cuRealizari, fereastra: true,
    pregateste: (p) => p.getByRole('button', { name: 'Profil pentru Ana Rusu' }).click(),
    gata: (p) => p.getByRole('dialog', { name: 'Profil membru' }),
  },
];

for (const cadru of CADRE) captureaza(cadru);
