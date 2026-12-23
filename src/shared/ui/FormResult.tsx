import type { ReactNode } from 'react';
import { Card } from './Card';
import styles from './FormResult.module.css';

/** Ce rămâne în locul formularului după trimitere: bifa, titlul și explicația. */
export const FormResult = ({ title, children, 'data-css': dataCss }: {
  title: string;
  children: ReactNode;
  /** Bifa primește același nume cu `-mark` la sfârșit. */
  'data-css': string;
}) => (
  <Card highlighted className={styles.result} data-css={dataCss} role="status">
    <span className={styles.mark} data-css={`${dataCss}-mark`} aria-hidden="true">✓</span>
    <h2>{title}</h2>
    {children}
  </Card>
);
