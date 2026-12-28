import styles from './BirthDateField.module.css';
import { useState } from 'react';
import { Field } from '../../../shared/ui/Field';

/**
 * Data nașterii într-un SINGUR câmp scris: `zz.ll.aaaa`, tastatură numerică pe
 * telefon, punctele puse automat. Înlocuiește cele 3 select-uri (zi/lună/an) —
 * pe mobil erau 3 deschideri de picker pentru o singură informație.
 *
 * Contractul cu restul aplicației nu se schimbă: componenta menține un
 * `<input type="hidden" name="dataNasterii">` în format ISO `yyyy-mm-dd`, exact
 * ce citește `validate()` din `lib/validation.ts`.
 */

const pad2 = (n: string) => n.padStart(2, '0');

/** „12081990" → „12.08.1990" (punctele apar singure, în timp ce scrii). */
export const formatMask = (raw: string): string => {
  const d = raw.replace(/\D/g, '').slice(0, 8);
  const parts = [d.slice(0, 2), d.slice(2, 4), d.slice(4, 8)].filter((p) => p.length > 0);
  return parts.join('.');
};

/** „12.08.1990" → „1990-08-12" (sau '' dacă nu e completă). */
export const toISO = (masked: string): string => {
  const d = masked.replace(/\D/g, '');
  if (d.length !== 8) return '';
  return `${d.slice(4, 8)}-${pad2(d.slice(2, 4))}-${pad2(d.slice(0, 2))}`;
};

/** „1990-08-12" → „12.08.1990" (pentru valoarea venită din afară). */
export const fromISO = (iso: string): string => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  return m ? `${m[3]}.${m[2]}.${m[1]}` : '';
};

type Props = {
  /** Data în ISO (`yyyy-mm-dd`) sau '' — sursa de adevăr stă la părinte. */
  value: string;
  onChange: (iso: string) => void;
  error?: boolean;
  errMsg?: string;
  /** Text de sub câmp (ex. regula de vârstă). */
  hint?: string;
};

export const BirthDateField = ({ value, onChange, error, errMsg, hint }: Props) => {
  const [text, setText] = useState(() => fromISO(value));

  // Resetul formularului (`resetForm`) golește valoarea din afară — urmăm, la
  // schimbarea ei, chiar în randare: fără un cadru intermediar cu textul vechi.
  // Ce trimitem noi se notează în `onChange`: altfel golul unei date incomplete
  // s-ar întoarce ca un reset și ar șterge tot ce e scris.
  const [valoareUrmata, setValoareUrmata] = useState(value);
  if (value !== valoareUrmata) {
    setValoareUrmata(value);
    if (value === '' && text !== '') setText('');
    else if (value !== '' && toISO(text) !== value) setText(fromISO(value));
  }

  return (
    <>
      <input type="hidden" name="dataNasterii" value={toISO(text)} readOnly />
      <Field
        label="Data nașterii *"
        className={styles.cifre}
        inputCss="e3-input"
        aria-label="Data nașterii, în format zi punct lună punct an"
        inputMode="numeric"
        autoComplete="bday"
        placeholder="zz.ll.aaaa"
        error={error ? errMsg ?? 'Data nașterii nu e validă.' : undefined}
        hint={hint}
        value={text}
        onChange={(e) => {
          const camp = e.target;
          const masked = formatMask(camp.value);
          const iso = toISO(masked);
          // Cursorul rămâne după aceeași cifră. Altfel sare la capăt, iar ziua
          // corectată la mijloc și-ar primi cifra nouă la sfârșitul anului.
          const cursor = formatMask(camp.value.slice(0, camp.selectionStart ?? undefined)).length;
          camp.value = masked;
          camp.setSelectionRange(cursor, cursor);
          setText(masked);
          setValoareUrmata(iso);
          onChange(iso);
        }}
      />
    </>
  );
};
