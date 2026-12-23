import { SNAPSHOT_CONFIG, type EventConfig } from '../../../src/shared/content/eventConfig';

/**
 * O ediție cu date fixe, pentru testele care compară cu valori scrise de mână
 * („19 septembrie", „cu 2 zile înainte de start").
 *
 * Instantaneul din `edition.ts` se aliniază periodic pe ediția publicată. Un test
 * legat de el ar pica la fiecare aliniere fără ca vreo regulă să se fi schimbat.
 * Valorile de aici NU se actualizează la ediție nouă.
 */
export const EDITIA_DE_TEST: EventConfig = {
  ...SNAPSHOT_CONFIG,
  number: 7,
  launchNumber: 7,
  eventName: 'Hyrox Trial',
  concept: 'Outdoor Adaptive',
  tz: '+03:00',
  start: '2026-09-19T07:00:00',
  durationHours: 1,
  checkinFrom: '06:45',
  registrationDeadline: '2026-09-19T06:00:00',
  launchAt: '2026-09-17T12:00:00',
  leaderboardLeadHours: 1,
  nextEditionAt: '2026-09-26T07:00:00',
  venue: { name: 'Stadionul „Dinamo”', city: 'Chișinău', mapQuery: '47.0264549,28.8185762', zoom: 16 },
  slots: { total: 30, waitlist: 10, occupiedFallback: 0 },
};
