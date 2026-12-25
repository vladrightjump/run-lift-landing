import type { ComponentProps } from 'react';
import styles from './Comutator.module.css';

/** Pornit sau oprit, cu eticheta lângă. Starea o spune `aria-pressed`, nu doar culoarea. */
export const Comutator = ({ pornit, children, className, ...buton }: { pornit: boolean } & Omit<ComponentProps<'button'>, 'type'>) => (
  <button {...buton} type="button" aria-pressed={pornit} className={className ? `${styles.comutator} ${className}` : styles.comutator}>
    {children}<span aria-hidden="true" />
  </button>
);
