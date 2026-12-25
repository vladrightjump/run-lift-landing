import type { CSSProperties } from 'react';
import type { axa } from '../lib/zile';
import suprafete from './Suprafete.module.css';
import grafic from './Grafic.module.css';
import styles from './Coloane.module.css';

/** Coloane de la zero, fiecare din una sau mai multe părți puse una peste alta. Se aleg ca zilele din `Grafic`: atingi sau tragi. */
export function Coloane({ coloane, culori, scala, treapta, reper, ales, muta, eticheta, citit, etichete }: {
  coloane: number[][]; culori: string[]; scala: ReturnType<typeof axa>; treapta: (v: number) => string;
  /** Media cu care se compară. */
  reper?: number | null;
  ales: number; muta: (i: number) => void; eticheta: string; citit: string; etichete: string[];
}) {
  const la = (v: number) => `${Math.round(v / scala.sus * 1000) / 10}%`;
  return <>
    <div className={grafic.grafic}>
      {scala.trepte.map((t) => <div key={t} aria-hidden="true" className={grafic.treapta} style={{ bottom: la(t) }}><span>{treapta(t)}</span></div>)}
      <div aria-hidden="true" className={styles.coloane} data-singura={culori.length === 1}>{coloane.map((parti, i) => <div key={i} data-ales={i === ales}>
        {parti.map((v, k) => v > 0 && <span key={k} className={suprafete.curge} style={{ height: la(v), '--culoare': culori[k] } as CSSProperties} />)}</div>)}</div>
      {reper != null && <div aria-hidden="true" className={styles.reper} style={{ bottom: la(reper) }} />}
      <input className={grafic.axa} type="range" min="0" max={coloane.length - 1} step="1" value={ales} aria-label={eticheta} aria-valuetext={citit} onChange={(e) => muta(Number(e.target.value))} />
    </div>
    <div aria-hidden="true" className={grafic.etichete}>{etichete.map((t, i) => <span key={i}>{t}</span>)}</div>
  </>;
}
