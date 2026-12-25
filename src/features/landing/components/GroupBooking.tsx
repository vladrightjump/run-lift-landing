import { ArrowUpRightIcon } from '@phosphor-icons/react/ArrowUpRight';
import { momentComplet } from '../../../shared/lib/formatare';
import { profilesEnabled } from '../../../shared/lib/memberAccess';
import { Button } from '../../../shared/ui/Button';
import { trialLink, type usePublicTrialStare } from '../../trial';
import styles from './GroupBooking.module.css';

type Sesiune = { starts_at: string; location: string };

/**
 * Cardul de rezervare: programul, locul și butonul principal al paginii. Următorul antrenament
 * se scrie aici doar când nu e deja pe cadran (`peCadran`): e mai târziu de o săptămână sau în ziua evenimentului.
 */
export function GroupBooking({ trial: { config, gata, status }, schedule, location, sesiune, peCadran }: {
  trial: ReturnType<typeof usePublicTrialStare>; schedule: string; location: string; sesiune: Sesiune | null; peCadran: boolean;
}) {
  const href = config && (sesiune || config.next_session === undefined) ? trialLink(config.bot_username) : null;
  const buton = href ? { href, text: 'Rezervă primul antrenament' }
    : gata && status === 'error' ? { href: '/despre-noi#prima-vizita', text: 'Verifică disponibilitatea' } : null;
  return <section className={styles.card} id="about" aria-label="Program și locație">
    {schedule && <p><strong>{schedule}</strong></p>}
    {sesiune && !peCadran && <p><span>Următorul antrenament</span>: <time dateTime={sesiune.starts_at}>{momentComplet(sesiune.starts_at)}</time></p>}
    {location && <address>
      <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(location)}`} target="_blank" rel="noopener noreferrer">{location}</a>
    </address>}
    <div className={styles.actions} id="prima-vizita">
      {buton ? <Button className={styles.button} href={buton.href}>{buton.text} <ArrowUpRightIcon weight="bold" aria-hidden="true" /></Button>
        : gata && status !== 'pending' && <p>Momentan nu sunt înscrieri deschise.</p>}
      {profilesEnabled && <a className={styles.join} href="/cont?grup=1">Solicită acces în grup</a>}
    </div>
  </section>;
}
