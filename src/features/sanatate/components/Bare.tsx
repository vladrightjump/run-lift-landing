import type { CSSProperties } from 'react';
import suprafete from './Suprafete.module.css';
import styles from './Miscare.module.css';

export const TREPTE = [{ nume: 'Ușor', culoare: 'var(--sn-usor)' }, { nume: 'Mediu', culoare: 'var(--sn-mediu)' }, { nume: 'Greu', culoare: 'var(--sn-greu)' }];
export type Bara = { nume: string; nota?: string; minute: number; pct: number; culoare: string };

/** Cât timp a stat pulsul pe fiecare treaptă, în minute și în procente. */
export const Bare = ({ bare }: { bare: Bara[] }) => <div className={styles.bare}>
  {bare.map(({ nume, nota, minute, pct, culoare }) => <div key={nume} className={styles.bara}>
    <p><b>{nume}{nota && <small>{nota}</small>}</b><span>{Math.round(minute)} min</span><strong>{pct}%</strong></p>
    <div aria-hidden="true" className={styles.jgheab}><div className={suprafete.curge} style={{ width: `${pct}%`, '--culoare': culoare } as CSSProperties} /></div></div>)}</div>;
