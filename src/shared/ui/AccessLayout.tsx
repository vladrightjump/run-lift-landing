import type { ReactNode } from 'react';
import { PaginaSticla } from './PaginaSticla';
import styles from './AccessLayout.module.css';

export function AccessLayout({children, admin=false, join=false}: {children:ReactNode; admin?:boolean; join?:boolean}) {
  // În admin, forma stă pe `<html>`, cu densitatea și butonul de cerneală ale adminului.
  return <PaginaSticla {...(admin && { 'data-forma': undefined })}><main className={styles.shell} data-css={admin ? 'admin-auth' : 'member-auth'}>
    <div className={styles.cover} data-fond="cerneala">
      <img src="/run-lift/tree-lined-group-run.webp" alt="Grupul Run + Lift la alergare în parc" fetchPriority="high" />
      <a href="/" className={styles.back}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
          <path d="M20 12H4m7-7-7 7 7 7"/>
        </svg>Înapoi la site
      </a>
      <div className={styles.mark}>Run <span>+</span> Lift</div>
      <div className={styles.place}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/>
        </svg>Chișinău, Moldova
      </div>
    </div>
    <div className={styles.panel}>
      <div className={styles.inner}>
        <p className={styles.eyebrow}>{admin ? 'Organizatori' : join ? 'Grupul din parc' : 'Cont de sportiv'}</p>
        {children}
      </div>
    </div>
  </main></PaginaSticla>;
}
