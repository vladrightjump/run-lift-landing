import type { Training } from '../../../shared/lib/member';
import { ziScurta, ziuaSaptamanii } from '../../../shared/lib/formatare';
import kit from './Kit.module.css';
import styles from './CineVine.module.css';

export function CineVine({ zile }: { zile: Training[] }) {
  const zi = zile.find((z) => z.status === 'scheduled');
  if (!zi?.coming.length) return null;
  return <section className={kit.sectiune}><h2>Cine vine</h2>
    <p>{ziuaSaptamanii(zi.date)}, {ziScurta(zi.date)}, {zi.starts_at}</p>
    <ul className={styles.nume}>{zi.coming.map((n, i) => <li key={i}>{n}</li>)}</ul>
  </section>;
}
