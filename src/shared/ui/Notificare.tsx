import type { ReactNode } from 'react';
import { Icon } from './Icon';
import controlStyles from './ControlStyles.module.css';
import styles from './Notificare.module.css';

export type ContinutNotificare = {
  titlu: string;
  detaliu?: ReactNode;
  /** Ce stă în semnul rotund: o pictogramă sau două-trei litere, ca „+1”. */
  semn?: ReactNode;
  /** Un semn desenat gata, care ia locul celui rotund cu tot cu pista lui. */
  insigna?: ReactNode;
  /** `accent` aprinde semnul și trage pista în jurul lui; `simplu` e pentru ce doar se știe. */
  ton?: 'accent' | 'simplu';
  actiune?: { eticheta: string; onAlege: () => void };
};

type Props = ContinutNotificare & {
  /** Fără el, notificarea nu se poate închide. */
  onInchide?: () => void;
  /** În cât timp pleacă singură. Atunci pista din jurul semnului arată cât mai rămâne. */
  durata?: number;
};

/**
 * Notificarea: un semn, un titlu și un rând de detaliu, cu cel mult o acțiune.
 *
 * Stă direct în pagină sau, când apare de la sine, în `NotificariZona`. `ToastAdmin` rămâne
 * pentru răspunsul la ce tocmai ai apăsat; aici vine ce s-a întâmplat fără tine.
 */
export const Notificare = ({ titlu, detaliu, semn, insigna, ton = 'accent', actiune, onInchide, durata }: Props) => (
  <div className={styles.notificare} data-css="notificare">
    {insigna ?? (
      <span className={`${styles.semn} ${ton === 'accent' ? styles.accent : ''}`} aria-hidden="true">
        {ton === 'accent' && (
          <svg className={styles.pista} viewBox="0 0 56 56">
            <circle cx="28" cy="28" r="26.5" />
            <circle className={styles.alergator} cx="28" cy="28" r="26.5" pathLength="100" style={durata ? { animationDuration: `${durata}ms` } : undefined} data-merge={durata ? '' : undefined} />
          </svg>
        )}
        <span className={styles.disc}>{semn}</span>
      </span>
    )}
    <div className={styles.text}>
      <p className={styles.titlu}>{titlu}</p>
      {detaliu && <p className={styles.detaliu}>{detaliu}</p>}
      {actiune && <button type="button" className={styles.actiune} onClick={actiune.onAlege}>{actiune.eticheta}</button>}
    </div>
    {onInchide && (
      <button type="button" className={`${controlStyles['admin-buton-icon']} ${styles.inchide}`} aria-label="Închide notificarea" onClick={onInchide}>
        <Icon nume="x" marime={18} />
      </button>
    )}
  </div>
);
