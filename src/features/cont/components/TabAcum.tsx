import type { Portal } from '../../../shared/lib/member';
import type { Panou } from '../data/usePanou';
import type { Progres } from '../../../shared/lib/prezente';
import type { Rezumat as Sumar } from '../lib/rezumat';
import { CardProgres } from './CardProgres';
import { CineVine } from './CineVine';
import { DupaAntrenament } from './DupaAntrenament';
import { Evenimente } from './Evenimente';
import { Feedback } from './Feedback';
import { ListaAntrenamente } from './ListaAntrenamente';
import { Mesaje } from './Mesaje';
import { ObiectiveleMele } from './ObiectiveleMele';
import { PrimulAntrenament } from './PrimulAntrenament';
import { Rezumat } from './Rezumat';
import { StareaPanoului } from './StareaPanoului';
import type { Tab } from './Taburi';
import { UrmatorulAntrenament } from './UrmatorulAntrenament';
import { Button } from '../../../shared/ui/Button';
import kit from './Kit.module.css';
import styles from './TabAcum.module.css';

export function TabAcum({ member, sursa, acum, cifre, sumar, alege, cereGrup }: {
  member: Portal; sursa: Panou; acum: number; cifre?: Progres; sumar?: Sumar; alege: (tab: Tab) => void; cereGrup: () => void;
}) {
  const { panou } = sursa;
  const inGrup = member.group_status === 'approved' || member.schedule_access || panou?.left_group;
  const zile = panou?.upcoming.filter((z) => Date.parse(z.at) > acum) ?? [];
  // Primul care are loc e deja în cardul mare.
  const urmator = zile.find((z) => z.status === 'scheduled');
  const dupa = zile.filter((z) => z !== urmator).slice(0, 3);
  return <div className={`${kit.grila} ${styles.grila}`}>
    <div className={kit.coloana}>
      {sumar && <Rezumat sumar={sumar} prenume={member.first_name} />}
      {!inGrup && <PrimulAntrenament member={member} cereGrup={cereGrup} />}
      {inGrup && (panou ? <UrmatorulAntrenament sursa={sursa} acum={acum} /> : <StareaPanoului sursa={sursa} />)}
      {panou?.feedback && <DupaAntrenament sursa={sursa} feedback={panou.feedback} />}
      {panou?.conversation && <Mesaje sursa={sursa} mesaje={panou.conversation} />}
      {panou && (inGrup || panou.linked) && <CardProgres sursa={sursa} cifre={cifre} conectare={!inGrup || !urmator} />}
      <div className={styles.pereche}>
        {panou ? <ObiectiveleMele sursa={sursa} lista={panou.goals} acum={acum} /> : !inGrup && <StareaPanoului sursa={sursa} />}
        {(member.group_status === 'approved' || member.schedule_access) && <Feedback sursa={sursa} />}
      </div>
    </div>
    <div className={kit.coloana}>
      <div className={styles.doarLat}><CineVine zile={zile} /></div>
      {inGrup && dupa.length > 0 && <section className={kit.sectiune}><h2>Urmează</h2>
        <ListaAntrenamente zile={dupa} legat={!!panou?.linked} />
        <Button compact variant="link" onClick={() => alege('grup')}>Tot programul →</Button></section>}
      <Evenimente member={member} panou={panou} />
      {member.online && <section className={kit.sectiune}><h2>Program online</h2>
        <Button compact variant="link" href="/antrenamente-online">Deschide programul →</Button></section>}
    </div>
  </div>;
}
