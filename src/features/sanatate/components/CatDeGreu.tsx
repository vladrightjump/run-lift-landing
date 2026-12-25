import { useState } from 'react';
import { procente, saptamanaDin, type Efort, type Repere, type Zi } from '../lib/zile';
import { minute, ziData } from '../lib/text';
import { Bare, TREPTE } from './Bare';
import sticla from './Sticla.module.css';
import styles from './Miscare.module.css';

/** Efortul săptămânii alese, după pulsul de prag sau cel maxim al omului, și ce s-ar schimba cu mai multă mișcare ușoară. */
export function CatDeGreu({ zile, ales, repere }: { zile: Zi[]; ales: number; repere: Repere | null }) {
  const [plus, setPlus] = useState(30);
  const saptamana = saptamanaDin(zile, ales);
  const efort = saptamana.reduce<Efort>((s, z) => [s[0] + z.efort[0], s[1] + z.efort[1], s[2] + z.efort[2]], [0, 0, 0]);
  const total = Math.round(efort[0] + efort[1] + efort[2]), pct = procente(efort);
  const text = !repere ? 'Apare după trei antrenamente cu puls, ca să știm ce înseamnă greu pentru tine.'
    : total ? `Săptămâna din ${ziData(saptamana[0])}: ${minute(total)}, față de ` + (repere.prag ? `pulsul tău de prag, ${repere.prag}.` : `pulsul tău maxim din ultimele 90 de zile, ${repere.maxim}.`)
    : `Săptămâna din ${ziData(saptamana[0])}: niciun antrenament cu puls.`;
  const cu = procente([efort[0] + plus, efort[1], efort[2]])[0];
  return <section className={`${sticla.panou} ${styles.greu}`} data-gol={!total}><h2 className={sticla.titlu}>Cât de greu a fost</h2>
    <p className={sticla.sub}>{text}</p>
    {total > 0 && <>
      <Bare bare={TREPTE.map((t, i) => ({ ...t, minute: efort[i], pct: pct[i] }))} />
      <div className={styles.plus}>
        <label htmlFor="ceas-plus"><span>Dacă adaugi mișcare ușoară</span><span>{plus} min</span></label>
        <input id="ceas-plus" className={styles.glisor} type="range" min="0" max="120" step="10" value={plus} onChange={(e) => setPlus(Number(e.target.value))} />
        <p aria-live="polite">{cu === pct[0] ? `Timpul ușor rămâne la ${cu}%.` : `Timpul ușor trece de la ${pct[0]}% la ${cu}%.`}</p>
      </div></>}
  </section>;
}
