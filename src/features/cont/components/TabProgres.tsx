import type { Portal } from '../../../shared/lib/member';
import type { Panou } from '../data/usePanou';
import type { Progres } from '../../../shared/lib/prezente';
import type { realizari } from '../../../shared/lib/realizari';
import type { Rezumat as Sumar } from '../lib/rezumat';
import { Realizari } from '../../../shared/ui/Realizari';
import { CalendarPrezente } from './CalendarPrezente';
import { CardProgres } from './CardProgres';
import { JurnalOnline } from './JurnalOnline';
import { Obiectiv } from './Obiectiv';
import { Recorduri } from './Recorduri';
import { Rezumat } from './Rezumat';
import { StareaPanoului } from './StareaPanoului';
import kit from './Kit.module.css';
import styles from './TabProgres.module.css';

/** Aici ajunge „Vezi realizările” din felicitare. */
export const ID_REALIZARI = 'realizari';

export function TabProgres({ member, sursa, cifre, sumar, reusite, azi }: {
  member: Portal; sursa: Panou; cifre?: Progres; sumar?: Sumar; reusite?: ReturnType<typeof realizari>; azi: string;
}) {
  const { panou } = sursa;
  return <div className={kit.grila}>
    {!panou ? <StareaPanoului sursa={sursa} /> : <>
      <div className={kit.coloana}>
        {sumar && <Rezumat sumar={sumar} prenume={member.first_name} />}
        <CardProgres sursa={sursa} cifre={cifre} />
        {cifre && <Obiectiv sursa={sursa} />}
        {!!cifre?.total && <CalendarPrezente zile={panou.trainings} />}
      </div>
      <div className={kit.coloana}>
        {reusite && !!cifre?.total && <section className={kit.sectiune}><h2 id={ID_REALIZARI} tabIndex={-1} className={styles.realizari}>Realizări</h2>
          <p>Le vezi doar tu și organizatorii.</p>
          <Realizari {...reusite} subtitlu="h3" /></section>}
        <Recorduri sursa={sursa} azi={azi} />
      </div></>}
    {member.online && <div className={styles.lat}><JurnalOnline history={member.history} /></div>}
  </div>;
}
