import { newsBy, type Portal } from '../../../shared/lib/member';
import type { Panou } from '../data/usePanou';
import { CineVine } from './CineVine';
import { Evenimente } from './Evenimente';
import { ListaAntrenamente } from './ListaAntrenamente';
import { StareaPanoului } from './StareaPanoului';
import { Button } from '../../../shared/ui/Button';
import kit from './Kit.module.css';

export function TabGrup({ member, sursa, acum, cereGrup }: { member: Portal; sursa: Panou; acum: number; cereGrup: () => void }) {
  const { panou } = sursa;
  const inGrup = member.group_status === 'approved' || member.schedule_access || panou?.left_group;
  const zile = panou?.upcoming.filter((z) => Date.parse(z.at) > acum) ?? [];
  return <div className={kit.grila}>
    <div className={kit.coloana}>
      <section className={kit.sectiune}><h2>Grupul din parc</h2>
        {!inGrup && member.group_status === 'pending' && <p>Organizatorii verifică cererea ta. Primești {newsBy(member)} când decid.</p>}
        {!inGrup && member.group_status !== 'pending' && <>
          <p>Antrenamente în parc cu grupul. După aprobare vezi programul și cine vine.</p>
          <Button compact variant="link" onClick={cereGrup}>Solicită acces în grup →</Button></>}
        {inGrup && (panou ? <>{panou.left_group ? <p>Nu mai ești în grupul din Telegram. Scrie-i unui organizator dacă vrei să revii.</p> : <ListaAntrenamente zile={zile} legat={panou.linked} />}
          <Button compact variant="link" href="/antrenament">Vezi programele publicate →</Button></> : <StareaPanoului sursa={sursa} />)}
      </section>
    </div>
    <div className={kit.coloana}>
      <CineVine zile={zile} />
      <Evenimente member={member} panou={panou} istoric />
    </div>
  </div>;
}
