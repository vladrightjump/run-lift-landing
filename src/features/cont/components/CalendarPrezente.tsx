import type { Dashboard } from '../../../shared/lib/member';
import { ziScurta } from '../../../shared/lib/formatare';
import { lunaCuAn } from '../lib/date';
import { peLuni } from '../lib/progres';
import kit from './Kit.module.css';
import styles from './CalendarPrezente.module.css';

/** Câte un pătrat pentru fiecare antrenament ținut: plin când ai confirmat, gol când nu. */
export function CalendarPrezente({ zile }: { zile: Dashboard['trainings'] }) {
  return <section className={kit.sectiune}><h2>Prezențe</h2>
    <p>Antrenamentele la care ai confirmat cu „Vin”.</p>
    {peLuni(zile, 6).map((l) => <div className={styles.luna} key={l.luna}>
      <h3>{lunaCuAn(l.luna + '-01')}</h3><span>{l.venite} din {l.zile.length}</span>
      <ul>{l.zile.map((z) => <li key={z.date} data-venit={z.came} aria-label={`${ziScurta(z.date)}: ${z.came ? 'confirmat' : 'fără confirmare'}`}>
        {Number(z.date.slice(8))}</li>)}</ul>
    </div>)}
  </section>;
}
