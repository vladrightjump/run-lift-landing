import sticla from './Sticla.module.css';
import styles from './Performanta.module.css';

/** Câteva alegeri scurte, una singură apăsată. */
export const Pastile = <Id extends string | number>({ eticheta, lista, aleasa, alege }: {
  eticheta: string; lista: readonly (readonly [Id, string])[]; aleasa: Id; alege: (id: Id) => void;
}) => <div role="group" aria-label={eticheta} className={styles.pastile}>
  {lista.map(([id, nume]) => <button key={id} type="button" className={sticla.contur} aria-pressed={id === aleasa} onClick={() => alege(id)}>{nume}</button>)}</div>;
