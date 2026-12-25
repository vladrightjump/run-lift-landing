import type { ReactNode } from 'react';
import { INSTAGRAM_URL, INSTAGRAM_HANDLE } from '../lib/config';
import { Bara } from './Bara';
import { Pagina } from './Pagina';
import styles from './CadruScurt.module.css';

/**
 * Cadrul paginilor scurte: fondul, bara cu logo și o linie de context,
 * conținutul centrat și, opțional, subsolul cu Instagram.
 *
 * Ecranul de așteptare (`ComingSoon`) își scrie singur antetul, dar cu aceleași clase.
 */
export const CadruScurt = ({
  meta,
  subsol = true,
  children,
}: {
  /** Linia din dreapta antetului, de exemplu „Run + Lift · Ediția 7”. */
  meta: ReactNode;
  subsol?: boolean;
  children: ReactNode;
}) => (
  <Pagina className={styles['cs-root']} data-css="cs-root">
    <Bara className={styles['cs-topbar']} data-css="cs-topbar">
      <a className={styles['cs-logo']} data-css={"cs-logo"} href="/">
        R<span className={styles['cs-accent']} data-css={"cs-accent"}>+</span>L
      </a>
      <span className={styles['cs-brand-meta']} data-css={"cs-brand-meta"}>{meta}</span>
    </Bara>

    <main className={styles['cs-main']} data-css={"cs-main"}>{children}</main>

    {subsol && (
      <footer className={styles['cs-footer']} data-css={"cs-footer"}>
        <span>Run + Lift · Chișinău</span>
        <a className={styles.legatura} href={INSTAGRAM_URL} target="_blank" rel="noopener noreferrer">
          Instagram {INSTAGRAM_HANDLE}
        </a>
      </footer>
    )}
  </Pagina>
);

/** Titlul mare al unei pagini scurte. */
export const TitluScurt = ({ children }: { children: ReactNode }) => (
  <h1 className={styles.titlu}>{children}</h1>
);
