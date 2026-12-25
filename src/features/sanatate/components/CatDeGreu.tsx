import { useState, type CSSProperties } from 'react';
import { procente, saptamanaDin, type Efort, type Zi } from '../lib/zile';
import { minute, ziData } from '../lib/text';
import sticla from './Sticla.module.css';
import styles from './Miscare.module.css';

export const TREPTE = [{ nume: 'Ușor', culoare: 'var(--sn-usor)' }, { nume: 'Mediu', culoare: 'var(--sn-mediu)' }, { nume: 'Greu', culoare: 'var(--sn-greu)' }];

/** Efortul săptămânii alese, după pulsul maxim al omului, și ce s-ar schimba cu mai multă mișcare ușoară. */
export function CatDeGreu({ zile, ales, maxim }: { zile: Zi[]; ales: number; maxim: number | null }) {
  const [plus, setPlus] = useState(30);
  const saptamana = saptamanaDin(zile, ales);
  const efort = saptamana.reduce<Efort>((s, z) => [s[0] + z.efort[0], s[1] + z.efort[1], s[2] + z.efort[2]], [0, 0, 0]);
  const total = Math.round(efort[0] + efort[1] + efort[2]), pct = procente(efort);
  const text = !maxim ? 'Apare după trei antrenamente cu puls, ca să știm ce înseamnă greu pentru tine.'
    : total ? `Săptămâna din ${ziData(saptamana[0])}: ${minute(total)}, față de pulsul tău maxim din ultimele 90 de zile, ${maxim}.`
    : `Săptămâna din ${ziData(saptamana[0])}: niciun antrenament cu puls.`;
  const cu = procente([efort[0] + plus, efort[1], efort[2]])[0];
  return <section className={`${sticla.panou} ${styles.greu}`} data-gol={!total}><h2 className={sticla.titlu}>Cât de greu a fost</h2>
    <p className={sticla.sub}>{text}</p>
    {total > 0 && <>
      <div className={styles.bare}>{TREPTE.map((t, i) => <div key={t.nume} className={styles.bara}>
        <p><b>{t.nume}</b><span>{Math.round(efort[i])} min</span><strong>{pct[i]}%</strong></p>
        <div aria-hidden="true" className={styles.jgheab}><div className={sticla.curge} style={{ width: `${pct[i]}%`, '--culoare': t.culoare } as CSSProperties} /></div></div>)}</div>
      <div className={styles.plus}>
        <label htmlFor="ceas-plus"><span>Dacă adaugi mișcare ușoară</span><span>{plus} min</span></label>
        <input id="ceas-plus" className={styles.glisor} type="range" min="0" max="120" step="10" value={plus} onChange={(e) => setPlus(Number(e.target.value))} />
        <p aria-live="polite">{cu === pct[0] ? `Timpul ușor rămâne la ${cu}%.` : `Timpul ușor trece de la ${pct[0]}% la ${cu}%.`}</p>
      </div></>}
  </section>;
}
