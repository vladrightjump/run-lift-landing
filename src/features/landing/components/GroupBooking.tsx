import { ArrowUpRightIcon } from '@phosphor-icons/react/ArrowUpRight';
import type { GroupSettings } from '../../../shared/content/groupHome';
import { momentComplet } from '../../../shared/lib/formatare';
import type { PublicHomepage } from '../../../shared/lib/homepagePublic';
import { profilesEnabled } from '../../../shared/lib/memberAccess';
import { useNow } from '../../../shared/lib/useNow';
import { Button } from '../../../shared/ui/Button';
import { trialLink, usePublicTrialStare } from '../../trial';
import styles from './CommunityHome.module.css';

export function GroupBooking({ homepage, settings }: { homepage: PublicHomepage; settings: GroupSettings }) {
  const { config, gata, status } = usePublicTrialStare();
  const now = useNow(60_000);
  const session = config?.next_session;
  const upcoming = session && Date.parse(session.starts_at) > now ? session : null;
  const href = config && (upcoming || session === undefined) ? trialLink(config.bot_username) : null;
  const location = upcoming?.location || homepage.trainingLocation;
  return <section className={styles.booking} id="about" aria-label="Program și locație">
    <div className={`${styles.frame} ${styles.bookingRow}`}>
      {(settings.schedule || upcoming) && <div className={styles.fact}>
        {settings.schedule && <p><strong>{settings.schedule}</strong></p>}
        {upcoming && <p><span>Următorul antrenament</span>: <time dateTime={upcoming.starts_at}>{momentComplet(upcoming.starts_at)}</time></p>}
      </div>}
      {location && <address className={styles.fact}>
        <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(location)}`} target="_blank" rel="noopener noreferrer">{location}</a>
      </address>}
      <div className={styles.actions} id="prima-vizita">
        {href ? <Button className={styles.bookingButton} href={href}>Rezervă primul antrenament <ArrowUpRightIcon weight="bold" aria-hidden="true" /></Button>
          : gata && status !== 'pending' && (status === 'error'
            ? <Button className={styles.bookingButton} href="/despre-noi#prima-vizita">Verifică disponibilitatea <ArrowUpRightIcon weight="bold" aria-hidden="true" /></Button>
            : <p>Momentan nu sunt înscrieri deschise.</p>)}
        {profilesEnabled && <a className={styles.join} href="/cont?grup=1">Solicită acces în grup</a>}
      </div>
    </div>
  </section>;
}
