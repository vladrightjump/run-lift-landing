import styles from './GroupPageLinks.module.css';

export function GroupPageLinks({ training = false }: { training?: boolean }) {
  return <nav className={styles.links} aria-label="Grupul Run + Lift">
    <a className={styles.legatura} href="/despre-noi">Despre grup <span aria-hidden="true">↗</span></a>
    {training && <a className={styles.legatura} href="/antrenament">Vezi antrenamentul <span aria-hidden="true">↗</span></a>}
  </nav>;
}
