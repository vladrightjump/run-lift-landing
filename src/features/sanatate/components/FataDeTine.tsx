import { useMemo, useState } from 'react';
import { Button } from '../../../shared/ui/Button';
import { axa, fataDeObicei, obisnuit, ZILE_CEAS, type Metrica, type Zi } from '../lib/zile';
import { FATA_DE, METRICI, ziData, ziNume } from '../lib/text';
import { Grafic } from './Grafic';
import sticla from './Sticla.module.css';
import styles from './FataDeTine.module.css';

const TOATE = ['somn', 'puls', 'hrv'] as const;
const PERIOADE = [30, ZILE_CEAS];
const arata = (m: Metrica, v: number | null) => v === null ? 'fără date' : METRICI[m].arata(v);

/** Somnul, pulsul în repaus și HRV, comparate numai cu ale aceluiași om. O valoare pe care ceasul n-o trimite deloc nu apare. */
export function FataDeTine({ zile, ales, alege }: { zile: Zi[]; ales: number; alege: (i: number) => void }) {
  const [aleasa, setAleasa] = useState<Metrica>('somn');
  const [perioada, setPerioada] = useState(PERIOADE[0]);
  const [tabel, setTabel] = useState(false);
  const axe = useMemo(() => TOATE.flatMap((m) => {
    const v = zile.map((z) => z[m]).filter((x) => x !== null);
    return v.length ? [{ m, axa: axa(v, METRICI[m].pas) }] : [];
  }), [zile]);
  if (!axe.length) return <section className={sticla.panou}><h2 className={sticla.titlu}>Tu față de tine</h2>
    <p className={sticla.sub}>Somnul, pulsul în repaus și HRV apar aici după prima noapte cu ceasul la mână. În aplicația COROS trebuie pornite măsurarea somnului și HRV.</p></section>;

  const { m: metrica, axa: scala } = axe.find(({ m }) => m === aleasa) ?? axe[0];
  const start = ZILE_CEAS - perioada, vazute = zile.slice(start), i = Math.max(0, ales - start), z = vazute[i];
  const banda = obisnuit(zile, metrica, ales), M = METRICI[metrica];
  return <section className={sticla.panou}>
    <div className={styles.cap}><h2 className={sticla.titlu}>Tu față de tine</h2>
      <div role="group" aria-label="Perioada" className={styles.perioade}>
        {PERIOADE.map((p) => <button key={p} type="button" className={sticla.contur} aria-pressed={p === perioada} onClick={() => setPerioada(p)}>{p} de zile</button>)}</div></div>
    <div className={styles.trup}>
      <div role="group" aria-label="Ce arată graficul" className={styles.fiole}>
        {axe.map(({ m, axa: { jos, sus } }) => {
          const v = zile[ales][m], b = obisnuit(zile, m, ales), fata = fataDeObicei(zile, m, ales);
          const nivel = (x: number) => Math.max(0, Math.min(1, (x - jos) / (sus - jos))) * 100;
          return <button key={m} type="button" className={styles.fiola} aria-pressed={m === metrica} onClick={() => setAleasa(m)}>
            <b>{METRICI[m].nume}</b>
            <span aria-hidden="true" className={styles.tub}>
              <span className={styles.sticlaTub}>
                {/* Un strop rămâne și la minim, ca fiola plină cu cea mai mică valoare să nu pară fără date. */}
                {v !== null && <span className={`${styles.lichid} ${sticla.curge}`} style={{ height: `${Math.max(4, nivel(v))}%` }}>
                  <svg className={styles.val} viewBox="0 0 240 10" preserveAspectRatio="none"><path d="M0 6Q30 -2 60 6T120 6T180 6T240 6V10H0Z" /></svg></span>}
                <span className={styles.luciu} />
              </span>
              {b && <span className={`${styles.banda} ${sticla.curge}`} style={{ bottom: `${nivel(b[0])}%`, height: `${nivel(b[1]) - nivel(b[0])}%` }} />}
            </span>
            <strong>{v === null ? '–' : METRICI[m].arata(v)}</strong>
            <span>{v === null ? 'fără date' : fata === null ? 'încă învățăm' : FATA_DE[fata]}{b && <><br />{METRICI[m].interval(b)}</>}</span>
          </button>;
        })}
      </div>
      <div>
        <div className={styles.cifra}><strong>{arata(metrica, z[metrica])}</strong><span>{M.nume}, {ziData(z)}</span></div>
        {tabel ? <div className={styles.tabel} tabIndex={0} role="region" aria-label={`${M.nume}, tabel`}><table><tbody>
          {[...vazute].reverse().map((r) => <tr key={r.iso}><th scope="row">{ziNume(r)}, {ziData(r)}</th><td>{arata(metrica, r[metrica])}</td></tr>)}</tbody></table></div>
          : <Grafic axa={scala} linii={[{ valori: vazute.map((r) => r[metrica]), lime: true }]} banda={banda} treapta={M.treapta} ales={i} muta={(k) => alege(start + k)}
            eticheta="Alege ziua din grafic" citit={`${ziData(z)}, ${arata(metrica, z[metrica])}`} etichete={[0, 1 / 3, 2 / 3, 1].map((q) => ziData(vazute[Math.round(q * (perioada - 1))]))} />}
        <div className={styles.jos}>
          <span className={sticla.legenda}>{banda && <span><i style={{ background: '#f1efe63d' }} />ce e obișnuit pentru tine</span>}</span>
          <Button variant="link" onClick={() => setTabel(!tabel)}>{tabel ? 'Arată graficul' : 'Arată ca tabel'}</Button></div>
      </div>
    </div>
  </section>;
}
