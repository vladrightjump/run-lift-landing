import styles from './Marquee.module.css';
import { useState } from 'react';

type Props = {
  /** Cuvintele de pe bandă, în ordine. Se repetă la nesfârșit. */
  items: string[];
};

/**
 * Banda rulantă dintre secțiuni: pasul cursei, scris pe o pastilă albă. Mișcarea,
 * pauza și împinsul din scroll stau în `Marquee.module.css` (`.e3-marquee*`).
 *
 * Conținutul e randat de DOUĂ ori: animația se oprește la -50% din pistă, deci
 * a doua copie ajunge exact unde era prima când bucla repornește. Copia e
 * `aria-hidden`, altfel cititoarele de ecran ar citi lista de două ori.
 *
 * Butonul de pauză nu e decor: o mișcare care nu se oprește singură trebuie să
 * poată fi oprită (WCAG 2.2.2), iar pauza la hover nu se pune — nu există pe
 * touch și nu se ajunge la ea cu tastatura.
 */
export const Marquee = ({ items }: Props) => {
  const [oprita, setOprita] = useState(false);

  if (items.length === 0) return null;

  const group = (hidden: boolean) => (
    <div className={styles['e3-marquee-group']} data-css="e3-marquee-group" aria-hidden={hidden || undefined}>
      {items.map((text, i) => (
        <span className={styles['e3-marquee-item']} data-css="e3-marquee-item" key={`${text}-${i}`}>
          {text}
        </span>
      ))}
    </div>
  );

  return (
    <div className={styles['e3-marquee']} data-css="e3-marquee" data-oprita={oprita}>
      <div className={styles.fereastra}>
        <div className={styles['e3-marquee-track']} data-css="e3-marquee-track">
          {group(false)}
          {group(true)}
        </div>
      </div>
      <button
        type="button"
        className={styles['e3-marquee-pauza']} data-css="e3-marquee-pauza"
        aria-pressed={oprita}
        aria-label={oprita ? 'Pornește banda' : 'Oprește banda'}
        onClick={() => setOprita((v) => !v)}
      >
        <span aria-hidden="true">{oprita ? '▶' : '❚❚'}</span>
      </button>
    </div>
  );
};
