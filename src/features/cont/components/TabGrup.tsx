import { newsBy, type Portal } from '../../../shared/lib/member';
import type { Panou } from '../data/usePanou';
import { CineVine } from './CineVine';
import { Evenimente } from './Evenimente';
import { ListaAntrenamente } from './ListaAntrenamente';
import { StareaPanoului } from './StareaPanoului';
import kit from './Kit.module.css';
import styles from './TabGrup.module.css';

export function TabGrup({ member, sursa, acum, cereGrup }: { member: Portal; sursa: Panou; acum: number; cereGrup: () => void }) {
  const { panou } = sursa;
  const inGrup = member.group_status === 'approved' || member.schedule_access || panou?.left_group;
  const zile = panou?.upcoming.filter((z) => Date.parse(z.at) > acum) ?? [];
  return <div className={styles.grila}>
    <div className={styles.coloana}>
      <section className={kit.sectiune}><h2>Grupul din parc</h2>
        {!inGrup && member.group_status === 'pending' && <p>Organizatorii verifică cererea ta. Primești {newsBy(member)} când decid.</p>}
        {!inGrup && member.group_status !== 'pending' && <>
          <p>Antrenamente în parc cu grupul. După aprobare vezi programul și cine vine.</p>
          <button type="button" className={kit.legatura} onClick={cereGrup}>Solicită acces în grup →</button></>}
        {inGrup && (panou ? <>{panou.left_group ? <p>Nu mai ești în grupul din Telegram. Scrie-i unui organizator dacă vrei să revii.</p> : <ListaAntrenamente zile={zile} legat={panou.linked} />}
          <a className={kit.legatura} href="/antrenament">Vezi programele publicate →</a></> : <StareaPanoului sursa={sursa} />)}
      </section>
    </div>
    <div className={styles.coloana}>
      <CineVine zile={zile} />
      <Evenimente member={member} panou={panou} istoric />
    </div>
  </div>;
}
