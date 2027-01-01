import { useEffect, useRef, type ReactNode, type RefObject } from 'react';
import type { Suprafata, useRegistration } from '../hooks/useRegistration';
import { useCampNecontrolat } from '../hooks/useCampNecontrolat';
import { TEXT_DECONECTAT } from '../hooks/useCiorna';
import { BirthDateField } from './BirthDateField';
import { Field } from '../../../shared/ui/Field';
import styles from './registrationStates.module.css';

/**
 * Partea de formular pe care o au amândouă suprafețele de înscriere: capcana
 * anti-bot și câmpurile cu mesajele lor, legate de ciorna comună.
 * Fiecare suprafață își așază singură câmpurile, în grila ei.
 */

type Reg = ReturnType<typeof useRegistration>;

/** `reg` văzut dintr-o suprafață: erorile apar și panoul se aduce în vedere doar dacă ea a trimis. */
export const peSuprafata = (reg: Reg, din: Suprafata) => ({
  ...reg,
  din,
  errors: reg.trimisDin && reg.trimisDin !== din ? {} : reg.errors,
  vedere: { inVedere: reg.deAdus?.din === din, onAdus: reg.adus },
});

type PropsFormular = {
  reg: ReturnType<typeof peSuprafata>;
  className: string;
  dataCss?: string;
  children: ReactNode;
};

export const FormularInscriere = ({ reg, className, dataCss, children }: PropsFormular) => {
  const { handleSubmit, hpProps, din, deconectat } = reg;
  return (
    <form
      noValidate
      onSubmit={(e) => handleSubmit(e, din)}
      className={`${styles.formular} ${className}`} data-css={dataCss}
    >
      {/* Capcană anti-bot: invizibilă pentru oameni, tentantă pentru scripturile
          care completează orice câmp. Verificată pe server. */}
      <input type="text" {...hpProps} />
      {deconectat && <p className={styles.deconectat}>{TEXT_DECONECTAT}</p>}
      {children}
    </form>
  );
};

const CAMPURI = {
  nume: {
    label: 'Nume *',
    type: 'text',
    placeholder: 'Popescu',
    autoComplete: 'family-name',
    mesaj: 'Completează numele de familie.',
  },
  prenume: {
    label: 'Prenume *',
    type: 'text',
    placeholder: 'Ana',
    autoComplete: 'given-name',
    mesaj: 'Completează prenumele.',
  },
  telefon: {
    label: 'Telefon *',
    type: 'tel',
    placeholder: '07xx xxx xxx',
    autoComplete: 'tel',
    mesaj: 'Numărul de telefon nu e valid.',
  },
  email: {
    label: 'Email *',
    type: 'email',
    placeholder: 'ana@email.ro',
    autoComplete: 'email',
    mesaj: 'Adresa de email nu e validă.',
  },
} as const;

type PropsCamp = {
  reg: Reg;
  nume: keyof typeof CAMPURI;
  /** Tastatura de pe telefon; formularul de sine stătător o cere, secțiunea nu. */
  inputMode?: 'tel' | 'email';
  campRef?: RefObject<HTMLInputElement | null>;
};

export const CampInscriere = ({ reg, nume, inputMode, campRef }: PropsCamp) => {
  const { mesaj, ...camp } = CAMPURI[nume];
  const valoare = reg.ciorna[nume] ?? '';
  const ref = useCampNecontrolat('value', valoare, reg.scris[nume] !== undefined, campRef);
  return (
    <Field
      {...camp}
      ref={ref}
      name={nume}
      defaultValue={valoare}
      onChange={(e) => reg.scrie(nume, e.target.value)}
      inputMode={inputMode}
      inputCss="e3-input"
      error={reg.errors[nume] ? mesaj : undefined}
    />
  );
};

export const CampDataNasterii = ({ reg, hint }: { reg: Reg; hint?: string }) => (
  <BirthDateField
    value={reg.ciorna.dataNasterii ?? ''}
    onChange={(text) => reg.scrie('dataNasterii', text)}
    error={!!reg.errors.dataNasterii}
    errMsg={reg.dateErrMsg}
    hint={hint}
  />
);

/**
 * După un eșec: formularul revine, fără erorile vechi. La un email refuzat, cursorul
 * merge în câmpul lui, în suprafața din care s-a apăsat. Se cheamă după efectul de
 * `autoFocus` al suprafeței, ca să aibă ultimul cuvânt.
 */
export const useRevenireLaFormular = (reg: Reg) => {
  const campEmail = useRef<HTMLInputElement>(null);
  const spreEmail = useRef(false);
  useEffect(() => {
    if (reg.phase !== 'form' || !spreEmail.current) return;
    spreEmail.current = false;
    campEmail.current?.focus({ preventScroll: true });
    // Pentru `focus()`, un câmp de sub bara de sus e deja „la vedere”.
    campEmail.current?.scrollIntoView?.({ block: 'center' });
  }, [reg.phase]);
  const reiaFormularul = () => {
    spreEmail.current = reg.refuz?.fel === 'email';
    reg.setErrors({});
    reg.setPhase('form');
  };
  return { campEmail, reiaFormularul };
};
