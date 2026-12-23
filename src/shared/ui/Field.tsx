import type { ComponentProps, ReactNode } from 'react';
import styles from './Field.module.css';

type Shared = {
  /** Câmpul a picat validarea: contur roșu și `aria-invalid`. */
  invalid?: boolean;
  /** Ajunge pe rând, nu pe `<input>`. */
  'data-css'?: string;
};

/** Un câmp de text cu eticheta deasupra. Restul atributelor ajung pe `<input>`. */
export const Field = ({ label, invalid, 'data-css': dataCss, ...input }:
  Shared & { label: string } & Omit<ComponentProps<'input'>, 'className'>) => (
  <label className={styles.field} data-css={dataCss}>
    <span className={styles.label}>{label}</span>
    <input {...input} className={styles.input} aria-invalid={invalid || undefined} />
  </label>
);

/** O bifă cu textul ei, care poate conține linkuri. */
export const Checkbox = ({ children, invalid, 'data-css': dataCss, ...input }:
  Shared & { children: ReactNode } & Omit<ComponentProps<'input'>, 'className' | 'type' | 'children'>) => (
  <label className={invalid ? `${styles.checkbox} ${styles.invalid}` : styles.checkbox} data-css={dataCss}>
    <input {...input} type="checkbox" aria-invalid={invalid || undefined} />
    <span>{children}</span>
  </label>
);

/** Eroarea întregului formular, citită imediat de cititoarele de ecran. */
export const FormError = ({ children, 'data-css': dataCss }: { children: ReactNode; 'data-css'?: string }) => (
  <p className={styles.error} data-css={dataCss} role="alert">{children}</p>
);
