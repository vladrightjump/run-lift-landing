import type { ReactNode } from 'react';
import styles from './Segmente.module.css';

/**
 * Câteva butoane lipite într-o pastilă: o vedere, un format, o perioadă. Cel ales poartă
 * `aria-pressed`, iar cerneala alunecă sub el. Cu `multe`, fiecare buton se aprinde separat.
 */
export const Segmente = ({ eticheta, multe, className, children }: {
  eticheta: string; multe?: boolean; className?: string; children: ReactNode;
}) => (
  <div className={className ? `${styles.segmente} ${className}` : styles.segmente} data-multe={multe || undefined} role="group" aria-label={eticheta}>
    {children}
  </div>
);
