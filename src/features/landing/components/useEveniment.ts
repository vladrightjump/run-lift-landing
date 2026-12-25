import { useEditionDates, useEditionStrings, useEventConfig, useEventConfigSettled } from '../../../shared/lib/useEventConfig';

/**
 * Evenimentul publicat, sau `null` cât nu e anunțat și după final. Așteaptă configul live:
 * instantaneul de build poate fi o ediție trecută.
 */
export function useEveniment(acum: number) {
  const { eventName, showComingSoon, texts } = useEventConfig();
  const settled = useEventConfigSettled();
  const { EVENT_WHEN, EVENT_START_TIME, EVENT_WHERE, MAP_DIRECTIONS_URL } = useEditionStrings();
  const { EVENT_DATE, EVENT_END_DATE, REGISTRATION_DEADLINE, LAUNCH_DATE } = useEditionDates();
  const anuntat = !showComingSoon || acum >= LAUNCH_DATE.getTime();
  if (!settled || !anuntat || acum >= EVENT_END_DATE.getTime()) return null;
  return {
    nume: eventName, start: EVENT_DATE.getTime(), inCurs: acum >= EVENT_DATE.getTime(), inscriere: acum < REGISTRATION_DEADLINE.getTime(),
    cand: `${EVENT_WHEN}, ora ${EVENT_START_TIME}`, loc: EVENT_WHERE, harta: MAP_DIRECTIONS_URL,
    // Primul rând din „Pe scurt” e despre stații; pentru cine e și ce aduce stau în ultimele două.
    detalii: texts.summary.slice(-2),
  };
}
export type EvenimentPublic = NonNullable<ReturnType<typeof useEveniment>>;
