import { ArrowRightIcon } from '@phosphor-icons/react/ArrowRight';
import { momentComplet } from '../../../shared/lib/formatare';
import { profilesEnabled } from '../../../shared/lib/memberAccess';
import { Button } from '../../../shared/ui/Button';
import type { usePublicTrialStare } from '../../trial';
import styles from './GroupBooking.module.css';

type Sesiune = { starts_at: string; location: string };

/**
 * Rezervarea de sub titlu: programul, locul și butonul principal al paginii. Următorul antrenament
 * se scrie aici doar când nu e deja pe pistă (`pePista`): e mai târziu de o săptămână sau în ziua evenimentului.
 */
export function GroupBooking({ trial: { gata, status }, rezervare, schedule, location, sesiune, pePista }: {
  trial: ReturnType<typeof usePublicTrialStare>; rezervare: string | null; schedule: string; location: string; sesiune: Sesiune | null; pePista: boolean;
}) {
  const buton = rezervare ? { href: rezervare, text: 'Rezervă primul antrenament' }
    : gata && status === 'error' ? { href: '/despre-noi#prima-vizita', text: 'Verifică disponibilitatea' } : null;
  return <section className={styles.rezervare} id="about" aria-label="Program și locație">
    <div className={styles.program}>
      {schedule && <p><strong>{schedule}</strong></p>}
      {sesiune && !pePista && <p><span>Următorul antrenament</span>: <time dateTime={sesiune.starts_at}>{momentComplet(sesiune.starts_at)}</time></p>}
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
