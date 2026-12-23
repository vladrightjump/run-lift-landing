import type { Panou } from '../data/usePanou';
import { Button } from '../../../shared/ui/Button';
import schelet from './Schelet.module.css';
import styles from './StareaPanoului.module.css';

/** Cât panoul se încarcă sau când cererea lui eșuează; restul paginii rămâne folosibil. */
export function StareaPanoului({ sursa }: { sursa: Panou }) {
  if (!sursa.eroare) return <div className={styles.schelet} role="status" aria-label="Se încarcă antrenamentele"><span className={schelet.bloc} /><span className={schelet.bloc} /></div>;
  return <section className={styles.eroare}>
    <p role="alert">Antrenamentele nu au putut fi încărcate.</p>
    <Button compact variant="secondary" size="small" onClick={sursa.reincarca}>Reîncarcă</Button>
  </section>;
}
