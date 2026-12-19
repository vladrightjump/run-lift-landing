import type { ReactNode } from 'react';
import styles from './EcranStatistici.module.css';
import { toCsv } from '../../../../shared/lib/csv';

export const descarca = (nume: string, randuri: string[][]) => {
  const blob = new Blob(['\ufeff' + toCsv(randuri)], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = nume;
  a.click();
  URL.revokeObjectURL(a.href);
};

export const comuta = <T,>(lista: T[], v: T) => (lista.includes(v) ? lista.filter((x) => x !== v) : [...lista, v]);

/** Titlul unui card, cu o propoziție de lămurire și uneltele lui în dreapta. */
export const Antet = ({ id, titlu, sub, children }: { id: string; titlu: string; sub?: ReactNode; children?: ReactNode }) => (
  <header className={styles.antetSectiune}>
    <div>
      <h3 id={id}>{titlu}</h3>
      {sub && <p className={styles.subtitlu}>{sub}</p>}
    </div>
    {children && <div className={styles.unelte}>{children}</div>}
  </header>
);

/** O cifră mare: numărul, ce înseamnă, apoi un rând mic de context. */
export const Cifra = ({ eticheta, valoare, children, record }: {
  eticheta: string; valoare: ReactNode; children?: ReactNode; record?: boolean;
}) => (
  <div className={styles.cifra} data-record={record ? '' : undefined}>
    <dt>{eticheta}</dt>
    <dd>{valoare}</dd>
    {children}
  </div>
);
