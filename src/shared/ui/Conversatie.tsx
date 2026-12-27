import type { ReactNode } from 'react';
import styles from './Conversatie.module.css';

export type Replica = { id: string; text: string; /** A scris cel care se uită. */ mea: boolean; detalii: ReactNode; nou?: boolean };

/** Replicile unei conversații, cele vechi primele. Peste `laVedere`, restul stau strânse deasupra. */
export function Conversatie({ replici, laVedere = 6, eticheta }: { replici: Replica[]; laVedere?: number; eticheta: string }) {
  const vechi = replici.slice(0, -laVedere);
  const lista = (randuri: Replica[], nume: string) => <ol className={styles.lista} aria-label={nume}>{randuri.map((r) =>
    <li key={r.id} className={r.mea ? styles.mea : undefined}>
      <p>{r.text}</p>
      <small>{r.nou && <strong>Nou · </strong>}{r.detalii}</small>
    </li>)}</ol>;
  return <div className={styles.conversatie}>
    {vechi.length > 0 && <details><summary>Mesaje mai vechi ({vechi.length})</summary>{lista(vechi, `${eticheta}, mai vechi`)}</details>}
    {lista(replici.slice(-laVedere), eticheta)}
  </div>;
}
