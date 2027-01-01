import type { ReactNode, Ref, RefObject } from 'react';
import type { FieldName } from '../../../shared/lib/validation';
import type { useRegistration } from '../hooks/useRegistration';
import { BirthDateField } from './BirthDateField';
import { Field } from '../../../shared/ui/Field';
import styles from './registrationStates.module.css';

/**
 * Partea de formular pe care o au amândouă suprafețele de înscriere: capcana
 * anti-bot, câmpurile cu mesajele lor și ștergerea erorii când omul scrie.
 * Fiecare suprafață își așază singură câmpurile, în grila ei.
 */

type Reg = ReturnType<typeof useRegistration>;

type PropsFormular = {
  reg: Reg;
  /** Al suprafeței, nu al hookului: pagina și fereastra au fiecare formularul ei. */
  formRef: RefObject<HTMLFormElement | null>;
  className: string;
  dataCss?: string;
  children: ReactNode;
};

export const FormularInscriere = ({ reg, formRef, className, dataCss, children }: PropsFormular) => {
  const { handleSubmit, clearErrorFor, hpProps } = reg;
  return (
    <form
      ref={formRef}
      noValidate
      onSubmit={handleSubmit}
      onInput={(e) => {
        const name = (e.target as HTMLElement).getAttribute('name') as FieldName | null;
        if (name && name !== 'acord') clearErrorFor(name);
      }}
      className={`${styles.formular} ${className}`} data-css={dataCss}
    >
      {/* Capcană anti-bot: invizibilă pentru oameni, tentantă pentru scripturile
          care completează orice câmp. Verificată pe server. */}
      <input type="text" {...hpProps} />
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
  campRef?: Ref<HTMLInputElement>;
};

export const CampInscriere = ({ reg, nume, inputMode, campRef }: PropsCamp) => {
  const { mesaj, ...camp } = CAMPURI[nume];
  return (
    <Field
      {...camp}
      ref={campRef}
      name={nume}
      inputMode={inputMode}
      inputCss="e3-input"
      error={reg.errors[nume] ? mesaj : undefined}
    />
  );
};

export const CampDataNasterii = ({ reg, hint }: { reg: Reg; hint?: string }) => (
  <BirthDateField
    value={reg.birthISO}
    onChange={(iso) => {
      // Câmpul dă ISO; `useRegistration` ține {d,m,y}.
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
      reg.setBirth(m ? { d: String(Number(m[3])), m: String(Number(m[2])), y: m[1] } : { d: '', m: '', y: '' });
      reg.clearErrorFor('dataNasterii');
    }}
    error={!!reg.errors.dataNasterii}
    errMsg={reg.dateErrMsg}
    hint={hint}
  />
);

/** După un eșec: formularul revine, fără erorile vechi. */
export const reiaFormularul = (reg: Reg) => {
  reg.setErrors({});
  reg.setPhase('form');
};
