import { ArrowRightIcon } from '@phosphor-icons/react/ArrowRight';
import { profilesEnabled } from '../../../shared/lib/memberAccess';
import { Button } from '../../../shared/ui/Button';
import type { usePublicTrialStare } from '../../trial';
import { candIncepe } from '../lib/saptamana';
import styles from './GroupBooking.module.css';

/** Rezervarea de sub titlu: când e următorul antrenament, programul, locul și butonul principal al paginii. */
export function GroupBooking({ trial: { gata, status }, rezervare, schedule, location, urmatorul, acum }: {
  trial: ReturnType<typeof usePublicTrialStare>; rezervare: string | null; schedule: string; location: string;
  /** Începutul următorului antrenament, în milisecunde. */
  urmatorul: number | null; acum: number;
}) {
  const cand = urmatorul === null ? null : candIncepe(urmatorul, acum);
  const buton = rezervare ? { href: rezervare, text: 'Rezervă primul antrenament' }
    : gata && status === 'error' ? { href: '/despre-noi#prima-vizita', text: 'Verifică disponibilitatea' } : null;
  return <section className={styles.rezervare} id="about" aria-label="Program și locație">
    <div className={styles.program}>
      {cand && <div className={styles.urmatorul}>
        <p>Următorul antrenament</p>
        <time dateTime={new Date(urmatorul!).toISOString()}><strong>{cand.scurt}</strong> <span>{cand.data}</span></time>
      </div>}
      {schedule && <p><strong>{schedule}</strong></p>}
      {location && <address>
        <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(location)}`} target="_blank" rel="noopener noreferrer">{location}</a>
      </address>}
    </div>
    <div className={styles.actions} id="prima-vizita">
      {buton ? <Button compact size="large" className={styles.button} href={buton.href}>{buton.text} <ArrowRightIcon weight="bold" aria-hidden="true" /></Button>
        : gata && status !== 'pending' && <p>Momentan nu sunt înscrieri deschise.</p>}
      {profilesEnabled && <a className={styles.join} href="/cont?grup=1">Solicită acces în grup</a>}
    </div>
  </section>;
}
