import type { Dashboard, Portal } from '../../../shared/lib/member';
import { lunaCuAn } from '../../../shared/lib/formatare';
import { vechime } from '../lib/date';
import { Button } from '../../../shared/ui/Button';
import kit from './Kit.module.css';
import styles from './Antet.module.css';

function stare(member: Portal, panou?: Dashboard): { text: string; ton: 'ok' | 'wait' | 'off' } {
  if (member.group_status === 'approved') {
    return panou?.member_status === 'cancelled' || panou?.left_group ? { text: 'În pauză', ton: 'wait' } : { text: 'Membru', ton: 'ok' };
  }
  if (member.group_status === 'pending') return { text: 'În verificare', ton: 'wait' };
  if (panou?.left_group) return { text: 'În pauză', ton: 'wait' };
  return { text: 'Fără grup', ton: 'off' };
}

export function Antet({ member, panou, azi, editeaza }: { member: Portal; panou?: Dashboard; azi: string; editeaza: () => void }) {
  const deCand = panou && vechime(panou.member_since, azi);
  const initiale = ((member.first_name[0] ?? '') + (member.last_name?.[0] ?? '')).toUpperCase() || (member.email?.[0] ?? '·').toUpperCase();
  const { text, ton } = stare(member, panou);
  return <div className={styles.antet}>
    <span className={styles.initiale} aria-hidden="true">{initiale}</span>
    <div className={styles.cine}>
      <h1>{member.first_name ? `${member.first_name} ${member.last_name ?? ''}`.trim() : 'Bine ai venit!'}</h1>
      <p><span className={kit.pill} data-tone={ton}>{text}</span>
        {panou && <span>din {lunaCuAn(panou.member_since)}{deCand && ` · de ${deCand}`}</span>}</p>
    </div>
    {member.first_name && <Button compact variant="secondary" size="small" onClick={editeaza} aria-label="Editează profilul">Editează</Button>}
  </div>;
}
