import { ArrowRightIcon } from '@phosphor-icons/react/ArrowRight';
import { useEditionDates, useEditionStrings, useEventConfig, useEventConfigSettled } from '../../../shared/lib/useEventConfig';
import { useNow } from '../../../shared/lib/useNow';
import styles from './EventCard.module.css';

/**
 * Evenimentul publicat, pe homepage-ul de grup. Apare singur la publicarea ediției
 * și dispare la final. Așteaptă configul live: instantaneul de build poate fi o
 * ediție trecută.
 */
export function EventCard() {
  const { eventName, showComingSoon } = useEventConfig();
  const settled = useEventConfigSettled();
  const { EVENT_WHEN, EVENT_START_TIME, EVENT_WHERE, MAP_DIRECTIONS_URL } = useEditionStrings();
  const { EVENT_END_DATE, REGISTRATION_DEADLINE, LAUNCH_DATE } = useEditionDates();
  const now = useNow(30_000);
  const anuntat = !showComingSoon || now >= LAUNCH_DATE.getTime();
  if (!settled || !anuntat || now >= EVENT_END_DATE.getTime()) return null;

  return <section className={styles.card} aria-labelledby="eveniment-titlu">
    <div>
      <p className={styles.label}>Eveniment</p>
      <h2 id="eveniment-titlu">{eventName}</h2>
      <p>{EVENT_WHEN}, ora {EVENT_START_TIME}</p>
      <p><a className={styles.place} href={MAP_DIRECTIONS_URL} target="_blank" rel="noopener noreferrer">{EVENT_WHERE}</a></p>
    </div>
    {now < REGISTRATION_DEADLINE.getTime()
      ? <a className={styles.button} href="/inscriere">Înscrie-te la eveniment <ArrowRightIcon weight="bold" aria-hidden="true" /></a>
      : <p>Înscrierile s-au închis.</p>}
  </section>;
}
