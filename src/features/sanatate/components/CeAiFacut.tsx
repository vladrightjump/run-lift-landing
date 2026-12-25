import type { CSSProperties } from 'react';
import { AZI, luneaDin, type Zi } from '../lib/zile';
import { minute, ziData, ziNume } from '../lib/text';
import { TREPTE } from './Bare';
import suprafete from './Suprafete.module.css';
import styles from './Miscare.module.css';

/** Ultimele șase săptămâni, în minute de mișcare. O zi apăsată mută toată pagina la ea. */
export function CeAiFacut({ zile, ales, alege }: { zile: Zi[]; ales: number; alege: (i: number) => void }) {
  const start = luneaDin(zile, AZI) - 35;
  return <section className={suprafete.panou}><h2 className={suprafete.titlu}>Ce ai făcut și când</h2>
    <p className={suprafete.sub}>Ultimele șase săptămâni, în minute. Apasă pe o zi și toată pagina merge la ea.</p>
    <div className={styles.calendar}>
      {[...'LMMJVSD'].map((l, i) => <span key={i} aria-hidden="true">{l}</span>)}
      {Array.from({ length: 42 }, (_, k) => {
        const i = start + k, z = zile[i];
        if (!z) return <button key={i} type="button" className={styles.zi} disabled aria-label="Zi care urmează"><small>{new Date(Date.parse(zile[AZI].iso) + (i - AZI) * 86_400_000).getUTCDate()}</small></button>;
        const total = z.efort[0] + z.efort[1] + z.efort[2];
        return <button key={i} type="button" className={styles.zi} aria-pressed={i === ales} data-miscare={z.minute > 0} data-grup={z.antr.some((a) => a.grup)} onClick={() => alege(i)}
          aria-label={`${ziNume(z)}, ${ziData(z)}, ${z.antr.map((a) => `${a.nume} ${minute(a.minute)}`).join(', ') || 'fără antrenament'}`}>
          <small>{z.nr === 1 || k === 0 ? ziData(z) : z.nr}</small>
          <strong>{z.minute || ''}</strong>
          <span className={styles.efort}>{total > 0 && z.efort.map((e, t) => <span key={t} style={{ width: `${e / total * 100}%`, '--culoare': TREPTE[t].culoare } as CSSProperties} />)}</span>
        </button>;
      })}
    </div>
    <div className={`${suprafete.legenda} ${styles.legenda}`}><b>Punctul portocaliu e Run + Lift</b>
      {TREPTE.map((t) => <span key={t.nume}><i style={{ '--culoare': t.culoare } as CSSProperties} />{t.nume.toLowerCase()}</span>)}</div>
  </section>;
}
