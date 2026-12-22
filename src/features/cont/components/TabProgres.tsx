import type { Portal } from '../../../shared/lib/member';
import type { Panou } from '../data/usePanou';
import { insigne, type Progres } from '../lib/progres';
import { CalendarPrezente } from './CalendarPrezente';
import { CardProgres } from './CardProgres';
import { JurnalOnline } from './JurnalOnline';
import { Obiectiv } from './Obiectiv';
import { Recorduri } from './Recorduri';
import { StareaPanoului } from './StareaPanoului';
import kit from './Kit.module.css';
import styles from './TabProgres.module.css';

export function TabProgres({ member, sursa, cifre, azi }: { member: Portal; sursa: Panou; cifre?: Progres; azi: string }) {
  const { panou } = sursa;
  return <div className={styles.grila}>
    {!panou ? <StareaPanoului sursa={sursa} /> : <>
      <div className={styles.coloana}>
        <CardProgres sursa={sursa} cifre={cifre} />
        {cifre && <Obiectiv sursa={sursa} />}
        {!!cifre?.total && <CalendarPrezente zile={panou.trainings} />}
      </div>
      <div className={styles.coloana}>
        <Recorduri sursa={sursa} azi={azi} />
        {!!cifre?.total && <section className={kit.sectiune}><h2>Insigne</h2>
          <ul className={styles.insigne}>{insigne(cifre).map((i) => <li key={i.nume} data-obtinuta={i.obtinuta}>
            <strong aria-hidden="true">{i.cifra}</strong>
            <span>{i.nume}<small>{i.obtinuta ? 'Obținută' : `${i.facut} din ${i.prag}`}</small></span></li>)}</ul></section>}
      </div></>}
    {member.online && <div className={styles.lat}><JurnalOnline history={member.history} /></div>}
  </div>;
}
