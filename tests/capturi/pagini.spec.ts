import type { Page } from '@playwright/test';
import { TITLU_REZUMAT } from '../../src/features/cont/lib/rezumat';
import { deriveEditionDates } from '../../src/shared/lib/config';
import { EDITIA_DE_TEST } from '../support/builders/editiaDeTest';
import { publicGiveaway, publicReel, publicStats, publicTrialConfig } from '../support/builders/public';
import { dateCeas } from '../support/builders/ceas';
import { antrenamenteRegulate, member, mesaj, obiectiv, panou } from '../support/builders/member';
import { program } from '../support/builders/onlineProgram';
import { saptamanaPublica } from '../support/builders/workouts';
import { captureaza, type Cadru } from './captura';

const { LAUNCH_DATE, LEADERBOARD_DATE, EVENT_DATE, REGISTRATION_DEADLINE } = deriveEditionDates(EDITIA_DE_TEST);
const MINUT = 60_000;
const INAINTE_DE_LANSARE = LAUNCH_DATE.getTime() - 90 * MINUT;
const INSCRIERI_DESCHISE = LEADERBOARD_DATE.getTime() - 90 * MINUT;
const INSCRIERI_INCHISE = Math.min(REGISTRATION_DEADLINE.getTime() + 10 * MINUT, EVENT_DATE.getTime() - MINUT);
/** Cât rezumatul stă în Acum. */
const IN_IANUARIE = Date.parse('2027-01-10T09:00:00Z');
const TOKEN = '123e4567-e89b-42d3-a456-426614174000';
const { slots } = EDITIA_DE_TEST;

const participants = ['Andrei P.', 'Maria C.', 'Ion V.'].map((nume) => ({ nume }));
const saptamana = [saptamanaPublica(1, { titlu: 'Intervale 1', corp: 'ÎNCĂLZIRE\n5 min alergare ușoară' })];
const proba = publicTrialConfig({ enabled: true, bot_username: 'ParkTrialBot', contact_text: 'Scrie-ne.' });
const deschis = { public_stats: publicStats({ count: 3, participants }) };
const asteptare = { public_stats: publicStats({ count: slots.total, participants }) };
const plin = { public_stats: publicStats({ count: slots.total, participants, waitlist: slots.waitlist }) };

const giveawayDeschis = { public_giveaway: publicGiveaway({ slug: 'bitonic-2026', ends_at: 'infinity' }) };

const completeaza = async (page: Page) => {
  await page.getByPlaceholder('Popescu').fill('Filip');
  await page.getByPlaceholder('Ana', { exact: true }).fill('Vladislav');
  await page.getByPlaceholder('07xx xxx xxx').fill('069509949');
  await page.getByPlaceholder('ana@email.ro').fill('pw@example.com');
  await page.getByPlaceholder('zz.ll.aaaa').fill('15.05.1994');
  await page.locator('input[name="acord"]').check();
};
const trimite = (page: Page) => page.getByRole('button', { name: /trimite înscrierea/i }).click();

/** Antrenament cu date fixe: cele din `antrenament()` se mută odată cu ziua rulării. */
const peData = (date: string, mine: 'yes' | null, coming: string[]) => ({
  date, at: `${date}T03:10:00.000Z`, starts_at: '06:10', location: 'Strada Vadul lui Vodă 21/3, Chișinău',
  status: 'scheduled' as const, mine, coming,
});
const membru = {
  ...member, group_status: 'approved', schedule_access: true, events_access: true, online_request: 'none',
  online: true, program, program_key: 'program',
};
const contActiv = {
  google_member: ({ p_action }: { p_action: string }) => p_action.startsWith('dash')
    ? panou({
      user_id: member.user_id, linked: true,
      trainings: [{ date: '2026-09-15', came: true }, { date: '2026-09-17', came: true }, { date: '2026-09-10', came: false }],
      upcoming: [peData('2026-10-08', 'yes', ['Maria', 'Ion']), peData('2026-10-13', null, [])],
      goals: [obiectiv('g1', 'Primii 5 km fără pauză', { reply: 'Bravo!', reply_to: 'Primii 5 km fără pauză', reply_by: 'Vlad', replied_at: '2026-10-05T09:00:00Z' })],
    })
    : membru,
};
/** Ziua datelor de la ceas e ziua capturilor, 7 octombrie 2026. */
const ceas = dateCeas('2026-10-07');
const faraNopti = {
  ...ceas, days: ceas.days.map((z) => ({ ...z, sleep: null, resting: null, hrv: null })), workouts: ceas.workouts.slice(-2),
};
const cuRealizari = {
  google_member: (cerere: { p_action: string }) => cerere.p_action.startsWith('dash')
    ? panou({ user_id: member.user_id, linked: true, trainings: antrenamenteRegulate }) : membru,
};
const dupaAntrenament = {
  google_member: ({ p_action }: { p_action: string }) => p_action.startsWith('dash') ? {
    ...contActiv.google_member({ p_action }),
    feedback: { open: { session: 's', date: '2026-10-06', effort: 3 } },
    conversation: [
      mesaj('m1', 'Mă doare genunchiul la fandări', { date: '2026-10-06' }),
      mesaj('m2', 'Joi facem fără fandări. Vino mai devreme și ne uităm împreună.', { author: 'Vlad', created_at: '2026-10-06T10:00:00Z', new: true }),
    ],
  } : membru,
};
const cuCeas = (member_watch: object) => ({ ...contActiv, member_watch });
const fila = (name: string) => (page: Page) => page.getByRole('tab', { name }).click();
const contNou = (page: Page) => page.getByRole('button', { name: 'Creează un cont' }).click();

const CADRE: Cadru[] = [
  { nume: 'acasa-grup', url: '/?preview=group', gata: (p) => p.getByRole('navigation', { name: 'Navigare principală' }), raspunsuri: { public_trial_config: proba, public_weekly_workouts: saptamana } },
  { nume: 'coming-soon', url: '/?preview=soon', moment: INAINTE_DE_LANSARE, gata: (p) => p.locator('[data-css~="cs-title"]') },
  {
    nume: 'coming-soon-dialog', url: '/?preview=soon', moment: INAINTE_DE_LANSARE, fereastra: true,
    pregateste: (p) => p.getByRole('button', { name: /anunță-mă la lansare/i }).click(),
    gata: (p) => p.getByRole('dialog'),
  },
  { nume: 'landing', url: '/?preview=landing', moment: INSCRIERI_DESCHISE, raspunsuri: { ...deschis, public_training_reels: [publicReel()] }, gata: (p) => p.locator('#inscriere') },
  { nume: 'landing-lista-de-asteptare', url: '/?preview=landing', moment: INSCRIERI_DESCHISE, raspunsuri: asteptare, gata: (p) => p.getByRole('button', { name: /lista de așteptare/i }) },
  { nume: 'landing-plin', url: '/?preview=landing', moment: INSCRIERI_DESCHISE, raspunsuri: plin, gata: (p) => p.locator('#inscriere [data-css~="e3-reg-panel-title"]') },
  {
    nume: 'landing-inscriere-peste-pagina', url: '/?preview=landing', moment: INSCRIERI_DESCHISE, raspunsuri: deschis, fereastra: true,
    pregateste: (p) => p.getByRole('link', { name: /înscrie-te|rezervă-ți locul/i }).filter({ visible: true }).first().click(),
    gata: (p) => p.getByRole('dialog', { name: /înscriere/i }),
  },
  { nume: 'cine-vine', url: '/?preview=leaderboard', moment: LEADERBOARD_DATE.getTime() + MINUT, raspunsuri: deschis, gata: (p) => p.locator('#participanti') },
  { nume: 'intre-editii', url: '/?preview=next', raspunsuri: { public_trial_config: proba, public_weekly_workouts: saptamana }, gata: (p) => p.getByRole('region', { name: 'Primul tău antrenament cu noi.' }) },
  { nume: 'inscriere', url: '/inscriere', moment: INSCRIERI_DESCHISE, raspunsuri: deschis, gata: (p) => p.getByRole('button', { name: /trimite înscrierea/i }) },
  { nume: 'inscriere-erori', url: '/inscriere', mesaj: 'Verifică câmpurile marcate cu roșu.', moment: INSCRIERI_DESCHISE, raspunsuri: deschis, pregateste: trimite, gata: (p) => p.getByText('Completează numele de familie.') },
  {
    nume: 'inscriere-reusita', url: '/?preview=landing', mesaj: 'Înscrierea a fost trimisă!', moment: INSCRIERI_DESCHISE, raspunsuri: deschis,
    pregateste: async (p) => { await completeaza(p); await trimite(p); },
    gata: (p) => p.getByText(/verifică.*email|email.*confirm/i).first(),
  },
  {
    nume: 'inscriere-esuata', url: '/inscriere', mesaj: 'Înscrierea nu a putut fi trimisă.', moment: INSCRIERI_DESCHISE, raspunsuri: deschis,
    functie: ['submit-form', { message: 'boom' }, { status: 500 }],
    pregateste: async (p) => { await completeaza(p); await trimite(p); },
    gata: (p) => p.getByRole('button', { name: 'Încearcă din nou' }),
  },
  { nume: 'inscriere-lista-de-asteptare', url: '/inscriere', moment: INSCRIERI_DESCHISE, raspunsuri: asteptare, gata: (p) => p.getByRole('button', { name: /lista de așteptare/i }) },
  { nume: 'inscriere-plin', url: '/inscriere', moment: INSCRIERI_DESCHISE, raspunsuri: plin, gata: (p) => p.locator('[data-css~="e3-reg-panel-title"]') },
  { nume: 'inscriere-inchisa', url: '/inscriere', moment: INSCRIERI_INCHISE, raspunsuri: deschis, gata: (p) => p.locator('[data-css~="e3-reg-panel-title"]') },
  { nume: 'despre-noi', url: '/despre-noi', raspunsuri: { public_trial_config: proba, public_training_reels: [publicReel()] }, gata: (p) => p.locator('[data-css~="dn-footer"]') },
  { nume: 'confidentialitate', url: '/confidentialitate', gata: (p) => p.getByRole('heading', { name: 'Schimbări' }) },
  { nume: 'antrenament', url: '/antrenament', raspunsuri: { public_weekly_workouts: saptamana }, gata: (p) => p.getByRole('heading', { name: 'Intervale 1' }) },
  { nume: 'antrenament-gol', url: '/antrenament', gata: (p) => p.locator('h1') },
  { nume: 'online-autentificare', url: '/antrenamente-online', gata: (p) => p.getByRole('heading', { name: 'Intră în cont' }) },
  { nume: 'online-program', url: '/antrenamente-online', cont: true, raspunsuri: contActiv, pregateste: (p) => p.getByRole('button', { name: /^Ziua 1/ }).click(), gata: (p) => p.getByLabel('Am terminat antrenamentul') },
  { nume: 'giveaway-inactiv', url: '/giveaway', gata: (p) => p.getByRole('heading', { name: /niciun giveaway activ/i }) },
  { nume: 'giveaway-programat', url: '/giveaway', raspunsuri: { public_giveaway: publicGiveaway({ slug: 'bitonic-2026', stare: 'programat', ends_at: 'infinity' }) }, gata: (p) => p.getByRole('heading', { name: 'Run + Lift × BITONIC' }) },
  { nume: 'giveaway-deschis', url: '/giveaway', raspunsuri: giveawayDeschis, gata: (p) => p.getByLabel('Nume și prenume') },
  {
    nume: 'giveaway-regulament', url: '/giveaway#regulament', fereastra: true,
    raspunsuri: giveawayDeschis,
    gata: (p) => p.getByRole('dialog', { name: 'Regulament' }),
  },
  {
    nume: 'giveaway-greseli', url: '/giveaway', raspunsuri: giveawayDeschis,
    pregateste: async (p) => {
      await p.getByRole('button', { name: 'Intră în giveaway' }).click();
      await p.getByRole('alert').click();
    },
    gata: (p) => p.getByText('Verifică câmpurile marcate cu roșu.'),
  },
  {
    nume: 'giveaway-trimis', url: '/giveaway', raspunsuri: giveawayDeschis,
    pregateste: async (p) => {
      await p.getByLabel('Nume și prenume').fill('Ana Popescu');
      await p.getByLabel('Telefon').fill('069 123 456');
      await p.getByLabel('Email').fill('ana@example.com');
      await p.getByLabel('Instagram', { exact: true }).fill('@ana.run');
      await p.getByRole('checkbox', { name: /accept regulamentul/i }).check();
      await p.getByRole('button', { name: 'Intră în giveaway' }).click();
    },
    gata: (p) => p.getByRole('heading', { name: 'Ești în giveaway!' }),
  },
  { nume: 'confirmare', url: `/confirmare?token=${TOKEN}`, gata: (p) => p.getByRole('heading', { name: /înscriere confirmată/i }) },
  { nume: 'confirmare-invalida', url: '/confirmare?token=gresit', gata: (p) => p.getByRole('heading', { name: 'Link invalid' }) },
  { nume: 'dezabonare', url: `/unsubscribe?token=${TOKEN}`, raspunsuri: { unsubscribe: 'dezabonat' }, gata: (p) => p.getByRole('heading', { name: /te-am dezabonat/i }) },
  { nume: 'renunt', url: `/renunt?token=${TOKEN}`, gata: (p) => p.getByRole('heading', { name: /nu mai poți veni/i }) },
  { nume: 'cont-autentificare', url: '/cont', gata: (p) => p.getByRole('button', { name: 'Google', exact: true }) },
  {
    nume: 'cont-gresit', url: '/cont', functie: ['member-login', { error: 'credentials' }, { status: 401 }],
    pregateste: async (p) => {
      await p.getByLabel('Adresa de email').fill('ana@example.com');
      await p.locator('#member-pass').fill('parola-gresita');
      await p.getByRole('button', { name: 'Intră în cont' }).click();
    },
    gata: (p) => p.getByRole('alert'),
  },
  { nume: 'cont-nou', url: '/cont', pregateste: contNou, gata: (p) => p.getByRole('button', { name: 'Trimite codul' }) },
  {
    nume: 'cont-nou-cod', url: '/cont', functie: ['member-login', { sent: true }],
    pregateste: async (p) => {
      await contNou(p);
      await p.getByLabel('Adresa de email').fill('ana@example.com');
      await p.getByRole('button', { name: 'Trimite codul' }).click();
    },
    gata: (p) => p.getByLabel('Cod din email'),
  },
  ...['Acum', 'Grup', 'Progres', 'Cont'].map((nume): Cadru => ({
    nume: `cont-${nume.toLowerCase()}`, url: '/cont', cont: true, raspunsuri: contActiv, pregateste: fila(nume),
    gata: (p) => p.getByRole('tab', { name: nume, selected: true }),
  })),
  {
    nume: 'cont-dupa-antrenament', url: '/cont', cont: true, raspunsuri: dupaAntrenament,
    pregateste: (p) => p.getByRole('button', { name: 'Scrie-i antrenorului' }).click(),
    gata: (p) => p.getByRole('textbox', { name: 'Scrie-i antrenorului' }),
  },
  {
    nume: 'cont-realizari', url: '/cont', cont: true, raspunsuri: cuRealizari, pregateste: fila('Progres'),
    gata: (p) => p.getByRole('tab', { name: 'Progres', selected: true }),
  },
  {
    nume: 'cont-rezumat', url: '/cont', cont: true, moment: IN_IANUARIE, raspunsuri: cuRealizari,
    gata: (p) => p.getByRole('region', { name: TITLU_REZUMAT }).getByRole('button', { name: 'Fă o imagine' }),
  },
  {
    nume: 'cont-rezumat-imagine', url: '/cont', cont: true, moment: IN_IANUARIE, fereastra: true, raspunsuri: cuRealizari,
    pregateste: (p) => p.getByRole('button', { name: 'Fă o imagine' }).click(),
    gata: (p) => p.getByRole('dialog').getByRole('img'),
  },
  {
    nume: 'cont-formulare', url: '/cont', cont: true, raspunsuri: contActiv,
    pregateste: async (p) => {
      await p.getByRole('button', { name: 'Dă feedback' }).click();
      await p.getByRole('radio').first().check();
      await p.getByRole('button', { name: /^Schimbă:/ }).click();
    },
    gata: (p) => p.getByLabel('Schimbă obiectivul'),
  },
  {
    nume: 'cont-rezultat', url: '/cont', cont: true, raspunsuri: contActiv,
    pregateste: async (p) => {
      await fila('Progres')(p);
      await p.getByRole('button', { name: 'Adaugă un rezultat' }).click();
    },
    gata: (p) => p.getByLabel('Proba'),
  },
  {
    nume: 'cont-sanatate', url: '/cont', cont: true, pixeli: 300, raspunsuri: cuCeas(ceas), pregateste: fila('Sănătate'),
    gata: (p) => p.getByRole('heading', { name: 'Ziua în cifre' }),
  },
  ...([['Antrenament', 'Toate antrenamentele'], ['Alergare', 'Ritmul alergărilor'], ['Corp', 'Tu față de tine']] as const).map(([vedere, titlu]): Cadru => ({
    nume: `cont-sanatate-${vedere.toLowerCase()}`, url: '/cont', cont: true, pixeli: 300, raspunsuri: cuCeas(ceas),
    pregateste: async (p) => { await fila('Sănătate')(p); await fila(vedere)(p); },
    gata: (p) => p.getByRole('heading', { name: titlu }),
  })),
  {
    nume: 'cont-sanatate-fisa', url: '/cont', cont: true, pixeli: 300, fereastra: true, raspunsuri: cuCeas(ceas),
    pregateste: async (p) => { await fila('Sănătate')(p); await fila('Antrenament')(p); await p.getByRole('button', { name: /^Alergare/ }).last().click(); },
    gata: (p) => p.getByRole('dialog'),
  },
  {
    nume: 'cont-sanatate-acord-nou', url: '/cont', cont: true, pixeli: 300, fereastra: true,
    raspunsuri: cuCeas({ ...ceas, link: { ...ceas.link, agreed: false, fitness: null }, days: ceas.days.map((z) => ({ ...z, stats: null })), workouts: ceas.workouts.map((a) => ({ ...a, details: null })) }),
    pregateste: fila('Sănătate'), gata: (p) => p.getByRole('heading', { name: 'Acordul tău s-a schimbat' }),
  },
  {
    // Bara de sus și turnanta stau pe loc, deci se văd corect numai în fereastră.
    nume: 'cont-sanatate-sus', url: '/cont', cont: true, pixeli: 300, fereastra: true, raspunsuri: cuCeas(ceas), pregateste: fila('Sănătate'),
    gata: (p) => p.getByRole('heading', { name: 'Ziua în cifre' }),
  },
  {
    nume: 'cont-sanatate-fara-nopti', url: '/cont', cont: true, pixeli: 300, raspunsuri: cuCeas(faraNopti),
    pregateste: async (p) => { await fila('Sănătate')(p); await fila('Corp')(p); },
    gata: (p) => p.getByRole('heading', { name: 'Tu față de tine' }),
  },
  {
    nume: 'cont-sanatate-conectare', url: '/cont', cont: true, pixeli: 300, raspunsuri: cuCeas({ access: true, brands: ['coros'], link: null, days: [], workouts: [] }),
    pregateste: async (p) => { await fila('Sănătate')(p); await p.getByRole('button', { name: /^COROS/ }).click(); },
    gata: (p) => p.getByRole('heading', { name: 'Acordul tău' }),
  },
  {
    nume: 'cont-sanatate-schimbare', url: '/cont', cont: true, pixeli: 300, raspunsuri: cuCeas({ ...ceas, brands: ['coros', 'suunto'] }),
    pregateste: async (p) => { await fila('Sănătate')(p); await p.getByRole('button', { name: 'Schimbă ceasul' }).click(); await p.getByRole('button', { name: /^Suunto/ }).click(); },
    gata: (p) => p.getByRole('heading', { name: 'Acordul tău' }),
  },
  {
    nume: 'cont-sanatate-garmin', url: '/cont', cont: true, pixeli: 300, fereastra: true,
    raspunsuri: cuCeas({ access: true, brands: ['coros', 'garmin'], link: { ...ceas.link, provider: 'garmin', synced_at: null, fitness: null }, days: [], workouts: [] }),
    pregateste: fila('Sănătate'), gata: (p) => p.getByText(/^Garmin e conectat/),
  },
  {
    nume: 'cont-sanatate-deconectare', url: '/cont', cont: true, pixeli: 300, fereastra: true, raspunsuri: cuCeas(ceas),
    pregateste: async (p) => { await fila('Sănătate')(p); await p.getByRole('button', { name: 'Deconectează ceasul' }).click(); },
    gata: (p) => p.getByRole('alertdialog'),
  },
  {
    nume: 'cont-fara-grup', url: '/cont', cont: true,
    raspunsuri: {
      public_trial_config: proba,
      google_member: ({ p_action }: { p_action: string }) => p_action.startsWith('dash')
        ? panou({ user_id: member.user_id })
        : { ...member, group_status: 'none', schedule_access: false },
    },
    gata: (p) => p.getByRole('heading', { name: 'Rezervă primul antrenament' }),
  },
];

for (const cadru of CADRE) captureaza(cadru);
