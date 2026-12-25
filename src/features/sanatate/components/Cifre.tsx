import styles from './Performanta.module.css';

export type Cifra = { nume: string; valoare: string; nota?: string };
/** Valori scurte, fiecare cu numele ei și cu ce o face ușor de înțeles. */
export const Cifre = ({ cifre }: { cifre: Cifra[] }) => <dl className={styles.cifre}>
  {cifre.map(({ nume, valoare, nota }) => <div key={nume}><dt>{nume}</dt><dd><strong>{valoare}</strong>{nota && <span>{nota}</span>}</dd></div>)}</dl>;
