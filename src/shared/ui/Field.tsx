import { useState, type ComponentProps, type ReactNode } from 'react';
import { Button } from './Button';
import styles from './Field.module.css';

type Shared = {
  /** Câmpul a picat validarea: contur roșu și `aria-invalid`. */
  invalid?: boolean;
  /** Ajunge pe rând, nu pe `<input>`. */
  'data-css'?: string;
};

export type RowProps = Shared & {
  label: string;
  /** Litere de text și colțuri rotunjite, pentru ecranele de cont. */
  compact?: boolean;
  /** Mesajul de sub câmp. Marchează câmpul greșit și ia locul indiciului. */
  error?: string;
  hint?: string;
};

type TextProps = RowProps & {
  /** Atributul `data-css` al `<input>`-ului. */
  inputCss?: string;
} & ComponentProps<'input'>;

/** Rândul comun: eticheta deasupra, câmpul, apoi eroarea sau indiciul. */
export const Row = ({ label, compact, error, hint, 'data-css': dataCss, children }: Omit<RowProps, 'invalid'> & { children: ReactNode }) => (
  <label className={compact ? `${styles.field} ${styles.compact}` : styles.field} data-css={dataCss}>
    <span className={styles.label}>{label}</span>
    {children}
    {error ? <span className={styles.message}>{error}</span> : hint && <span className={styles.hint}>{hint}</span>}
  </label>
);
export const inputClass = (className?: string) => className ? `${styles.input} ${className}` : styles.input;

/** Un câmp de text cu eticheta deasupra. Restul atributelor, și `className`, ajung pe `<input>`. */
export const Field = ({ label, compact, invalid, error, hint, inputCss, className, 'data-css': dataCss, ...input }: TextProps) => (
  <Row label={label} compact={compact} error={error} hint={hint} data-css={dataCss}>
    <input {...input} className={inputClass(className)} data-css={inputCss} aria-invalid={invalid || !!error || undefined} />
  </Row>
);

/** Ca `Field`, pe mai multe rânduri. */
export const TextareaField = ({ label, compact, invalid, error, hint, className, 'data-css': dataCss, ...area }: RowProps & ComponentProps<'textarea'>) => (
  <Row label={label} compact={compact} error={error} hint={hint} data-css={dataCss}>
    <textarea {...area} className={inputClass(className)} aria-invalid={invalid || !!error || undefined} />
  </Row>
);

/** Ca `Field`, cu o listă de alegeri. `<option>`-urile vin în `children`. */
export const SelectField = ({ label, compact, invalid, error, hint, className, 'data-css': dataCss, ...select }: RowProps & ComponentProps<'select'>) => (
  <Row label={label} compact={compact} error={error} hint={hint} data-css={dataCss}>
    <select {...select} className={inputClass(className)} aria-invalid={invalid || !!error || undefined} />
  </Row>
);

/** Parola unui cont, cu butonul care o arată. `action` stă pe rând cu eticheta. */
export const PasswordField = ({ id, label, action, hint, invalid, 'aria-describedby': describedBy, ...input }:
  { id: string; label: string; action?: ReactNode; hint?: string; invalid?: boolean } & Omit<ComponentProps<'input'>, 'type' | 'className'>) => {
  const [visible, setVisible] = useState(false);
  const hintId = `${id}-hint`;
  return (
    <div className={`${styles.field} ${styles.compact}`}>
      <div className={styles.head}>
        <label className={styles.label} htmlFor={id}>{label}</label>
        {action}
      </div>
      <div className={styles.password}>
        <input
          {...input}
          id={id}
          type={visible ? 'text' : 'password'}
          className={styles.input}
          aria-invalid={invalid || undefined}
          aria-describedby={[hint && hintId, describedBy].filter(Boolean).join(' ') || undefined}
        />
        <Button variant="link" aria-label={visible ? 'Ascunde parola' : 'Arată parola'} aria-pressed={visible} onClick={() => setVisible(!visible)}>
          <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
            <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" />
            {visible && <path d="M3 3 21 21" />}
          </svg>
        </Button>
      </div>
      {hint && <span id={hintId} className={styles.hint}>{hint}</span>}
    </div>
  );
};

/** O bifă cu textul ei, care poate conține linkuri. `className` ajunge pe rând, `error` sub el. */
export const Checkbox = ({ children, invalid, error, className, 'data-css': dataCss, ...input }:
  Shared & { children: ReactNode; error?: string } & Omit<ComponentProps<'input'>, 'type' | 'children'>) => {
  const wrong = invalid || !!error;
  return (
    <>
      <label className={[styles.checkbox, wrong && styles.invalid, className].filter(Boolean).join(' ')} data-css={dataCss}>
        <input {...input} type="checkbox" className={styles.box} aria-invalid={wrong || undefined} />
        <span>{children}</span>
      </label>
      {error && <span className={styles.message}>{error}</span>}
    </>
  );
};

/** Eroarea întregului formular, citită imediat de cititoarele de ecran. */
export const FormError = ({ children, id, 'data-css': dataCss }: { children: ReactNode; id?: string; 'data-css'?: string }) => (
  <p id={id} className={styles.error} data-css={dataCss} role="alert">{children}</p>
);
