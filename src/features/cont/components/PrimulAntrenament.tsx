import { newsBy, type Portal } from '../../../shared/lib/member';
import { momentComplet } from '../../../shared/lib/formatare';
import { trialLink, usePublicTrialStare } from '../../trial';
import { Sageata } from './Sageata';
import { Card } from '../../../shared/ui/Card';
import { Button } from '../../../shared/ui/Button';
import kit from './Kit.module.css';
import styles from './PrimulAntrenament.module.css';

/** Cine nu e încă în grup: proba din bot, apoi cererea de grup. Fără cifre goale. */
export function PrimulAntrenament({ member, cereGrup }: { member: Portal; cereGrup: () => void }) {
  const { config } = usePublicTrialStare();
  const legatura = config && trialLink(config.bot_username);
  const inVerificare = member.group_status === 'pending';
  return <Card compact as="section" className={styles.card}>
    <h2>{inVerificare ? 'Cererea ta e la organizatori' : 'Rezervă primul antrenament'}</h2>
    {inVerificare ? <p>Organizatorii verifică cererea ta. Primești {newsBy(member)} când decid.</p>
      : <p>{member.group_status === 'declined' ? 'Cererea ta nu a fost aprobată. Poți trimite una nouă.'
        : 'Vino la o probă și cunoaște grupul. Ne antrenăm împreună pentru HYROX, indiferent de nivel.'}</p>}
    {config?.next_session && !inVerificare && <p><strong>Următorul: {momentComplet(config.next_session.starts_at)}</strong><br />{config.next_session.location}</p>}
    <div className={`${kit.actiuni} ${styles.actiuni}`}>
      {legatura && !inVerificare && <Button compact size="large" href={legatura}>Rezervă în Telegram <Sageata /></Button>}
      {!inVerificare && <Button compact variant={legatura ? 'secondary' : 'primary'} size={legatura ? 'small' : 'large'} onClick={cereGrup}>Solicită acces în grup</Button>}
    </div>
  </Card>;
}
