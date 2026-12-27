import type { Locator } from '@playwright/test';
import type { EcranRegistru } from '../../src/features/admin/navigatie/adminNavigatie';
import { adminControlsData } from './builders/admin';
import { configRow } from './builders/config';
import { EDITIA_DE_TEST } from './builders/editiaDeTest';
import { dateFeedback } from './builders/feedback';
import { dateGiveaway, participareGiveaway } from './builders/giveaway';
import { oameniBrowser } from './builders/oameni';
import { antrenamentNotat, intrebari, obiectiv, omCuObiective, mesajMembru, omCuMesaje } from './builders/member';
import { publicHomepage } from './builders/public';
import { logEntry } from './builders/registrations';
import { saptamanaDeNoutati } from './builders/noutati';
import { comandaSala } from './builders/sala';
import { salaBrowser, salaBrowserResponses } from './builders/salaBrowser';
import { trialBrowserData } from './builders/trialBrowser';
import { workout } from './builders/workouts';

/** Date pentru fiecare ecran din admin și reperul care arată că s-au afișat. */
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
const editie = EDITIA_DE_TEST.number;
export const raspunsuriEcrane = {
  ...salaBrowserResponses(sala),
  ...adminControlsData(editie),
  admin_noutati: saptamanaDeNoutati(moment.getTime()),
  public_config: EDITIA_DE_TEST,
  public_homepage: publicHomepage({ homepage_mode: 'community' }),
  admin_sala_date: sala,
  admin_list_weekly_workout: [workout({ titlu: 'Forță și tempo' })],
  admin_get_event_config: [configRow({ editie, config: EDITIA_DE_TEST })],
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
  admin_oameni: oameniBrowser(),
  admin_goals: [omCuObiective([obiectiv('g1', 'Primii 5 km fără pauză')])],
  admin_messages: [
    omCuMesaje('ana', 'Ana Popescu', [
      mesajMembru('m1', 'Mă doare genunchiul la fandări', { date: '2026-10-06', effort: 3 }),
    ], { account: true }),
    omCuMesaje('ion', 'Ion Rusu', [
      mesajMembru('m2', 'Pot veni joi cu un prieten?', { created_at: '2026-10-05T16:20:00Z', seen: true }),
      mesajMembru('m3', 'Sigur. Să vină cu 10 minute mai devreme.', { created_at: '2026-10-05T17:05:00Z', author: 'Vlad', delivered: true }),
    ]),
    omCuMesaje('maria', 'Maria Ionescu', [], { telegram: false, account: true }),
    omCuMesaje('dan', 'Dan Cojocaru', [], { telegram: false }),
  ],
  admin_training_feedback: [antrenamentNotat()],
  admin_training_asks: intrebari(),
  admin_sala_feedback_dashboard: dateFeedback({
    total: 1, feelings: [1, 0, 0, 0], topics: [0, 0, 1, 0, 0, 0], comment_count: 1,
    comments: [{ comment: sugestie, submitted_on: '2026-10-06' }],
  }),
};

const textVizibil = (text: string | RegExp) => (ecran: Locator) =>
  ecran.getByText(text, { exact: typeof text === 'string' }).filter({ visible: true }).first();

export const continutEcran: Record<EcranRegistru['cheie'], (ecran: Locator) => Locator> = {
  acum: (ecran) => ecran.getByRole('heading', { name: /după sondaj/ }),
  'grup-prezente': textVizibil(/Parcul Dumitru Râșcanu/),
  antrenament: textVizibil('Forță și tempo'),
  'grup-analiza': (ecran) => ecran.getByRole('heading', { name: 'Fiecare antrenament' }),
  statistici: (ecran) => ecran.getByRole('heading', { name: 'Recordurile' }),
  conturi: textVizibil('Niciun cont găsit.'),
  'grup-membri': textVizibil('@alergator_nou'),
  oameni: textVizibil('Elena Vieru'),
  'grup-donatii': textVizibil('Maria Ionescu · 1234'),
  'grup-obiective': textVizibil('Primii 5 km fără pauză'),
  'grup-mesaje': textVizibil('Mă doare genunchiul la fandări'),
  'grup-dupa': textVizibil('2 răspunsuri, 12 cu „Vin” la sondaj'),
  'grup-realizari': (ecran) => ecran.getByRole('heading', { name: 'Săptămâni la rând' }),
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
  'pagina-principala': (ecran) => ecran.getByRole('button', { name: 'Salvează și publică' }),
  'program-online': (ecran) => ecran.getByRole('heading', { name: 'Conținutul programului' }),
  'coming-soon': (ecran) => ecran.getByRole('heading', { name: 'Coming Soon' }),
  giveaway: textVizibil('Andrei Dima'),
  'giveaway-extragere': (ecran) => ecran.getByRole('heading', { name: /Extragerea giveaway-ului/ }),
};
