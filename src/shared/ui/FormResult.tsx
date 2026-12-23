import type { ReactNode } from 'react';
import { Card } from './Card';
import styles from './FormResult.module.css';

/** Ce rămâne în locul formularului după trimitere: bifa, titlul și explicația. */
export const FormResult = ({ title, titleLevel: Title = 'h2', children, 'data-css': dataCss }: {
  title: string;
  /** `h3` când formularul stă într-o secțiune cu titlul ei. */
  titleLevel?: 'h2' | 'h3';
  children: ReactNode;
  /** Bifa primește același nume cu `-mark` la sfârșit. */
  'data-css': string;
}) => (
  <Card highlighted className={styles.result} data-css={dataCss} role="status">
    <span className={styles.mark} data-css={`${dataCss}-mark`} aria-hidden="true">✓</span>
    <Title className={styles.title}>{title}</Title>
    {children}
  </Card>
);
