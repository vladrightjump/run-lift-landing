import type { Panou } from '../data/usePanou';
import kit from './Kit.module.css';
import styles from './StareaPanoului.module.css';

/** Cât panoul se încarcă sau când cererea lui eșuează; restul paginii rămâne folosibil. */
export function StareaPanoului({ sursa }: { sursa: Panou }) {
  if (!sursa.eroare) return <div className={styles.schelet} role="status" aria-label="Se încarcă antrenamentele"><span /><span /></div>;
  return <section className={styles.eroare}>
    <p role="alert">Antrenamentele nu au putut fi încărcate.</p>
    <button type="button" className={kit.buton} onClick={sursa.reincarca}>Reîncarcă</button>
  </section>;
}
