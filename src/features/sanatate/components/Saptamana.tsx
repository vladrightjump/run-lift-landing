import { AZI, luneaDin, type Zi } from '../lib/zile';
import { minute, ziNume } from '../lib/text';
import suprafete from './Suprafete.module.css';
import styles from './Saptamana.module.css';

const Sageata = ({ d }: { d: string }) => <svg aria-hidden="true" width="18" height="18" viewBox="0 0 18 18">
  <path d={d} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>;

/** Săptămâna zilei alese. Inelul se umple cu mișcarea, până la o oră; punctul înseamnă Run + Lift. */
export function Saptamana({ zile, ales, alege }: { zile: Zi[]; ales: number; alege: (i: number) => void }) {
  const luni = luneaDin(zile, ales);
  return <div className={styles.rand}>
    <button type="button" className={`${suprafete.picatura} ${styles.sageata}`} aria-label="Săptămâna dinainte" disabled={luni <= 0} onClick={() => alege(Math.max(0, ales - 7))}><Sageata d="M11 4L6 9l5 5" /></button>
    <div role="group" aria-label="Alege ziua" className={styles.zile}>
      {Array.from({ length: 7 }, (_, k) => {
        const i = luni + k, z = zile.at(i < 0 ? zile.length : i);
        // Zilele dinaintea celor 90 și cele viitoare n-au ce arăta, dar își păstrează locul.
        const nr = z?.nr ?? new Date(Date.parse(zile[0].iso) + i * 86_400_000).getUTCDate();
        const grup = !!z?.antr.some((a) => a.grup);
        return <button key={i} type="button" className={styles.zi} disabled={!z} aria-pressed={i === ales} onClick={() => alege(i)}
          aria-label={`${ziNume({ w: (k + 1) % 7 })} ${nr}${!z ? i > AZI ? ', urmează' : '' : (z.minute ? `, ${minute(z.minute)} de mișcare` : ', fără antrenament') + (grup ? ', Run + Lift' : '')}`}>
          {'LMMJVSD'[k]}
          <span className={styles.cerc}>
            <svg aria-hidden="true" viewBox="-24 -24 48 48"><circle className={styles.fond} r="17" /><circle r="21" />
              {!!z?.minute && <circle className={styles.inel} r="21" pathLength="100" strokeDasharray={`${Math.round(Math.min(1, z.minute / 60) * 100)} 100`} transform="rotate(-90)" />}</svg>
            <b>{nr}</b>
          </span>
          <span className={styles.punct} data-grup={grup} />
        </button>;
      })}
    </div>
    <button type="button" className={`${suprafete.picatura} ${styles.sageata}`} aria-label="Săptămâna următoare" disabled={luni + 7 > AZI} onClick={() => alege(Math.min(AZI, ales + 7))}><Sageata d="M7 4l5 5-5 5" /></button>
  </div>;
}
