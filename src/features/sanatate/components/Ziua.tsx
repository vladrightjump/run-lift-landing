import { useState } from 'react';
import type { Training } from '../../../shared/lib/member';
import { AZI, type Zi } from '../lib/zile';
import { sfatulDeAzi, sfatulZilei, STARI, stareaDeStart, titlulZilei, ziData, ziNume } from '../lib/text';
import styles from './Ziua.module.css';

/** Ce spune ziua, într-o propoziție, și un singur lucru de făcut. */
export function Ziua({ zile, ales, urmatoarele, ora, usor, alege }: {
  zile: Zi[]; ales: number; urmatoarele: Training[]; ora: number; usor?: number; alege: (i: number) => void;
}) {
  const [simte, setSimte] = useState<number>();
  const zi = zile[ales], eAzi = ales === AZI, stare = simte ?? stareaDeStart(zile, AZI);
  const { titlu, rezumat } = titlulZilei(zile, ales, eAzi);
  const sfat = eAzi ? sfatulDeAzi(zile, stare, urmatoarele, ora, usor) : sfatulZilei(zi);
  return <div className={styles.ziua}>
    <div aria-live="polite">
      <div className={styles.nume}>{eAzi && 'Azi, '}{ziNume(zi)} {ziData(zi)}</div>
      <h2 className={styles.titlu}>{titlu}</h2>
      <p className={styles.rezumat}>{rezumat}</p>
    </div>
    <div className={styles.sfat} data-css="sfat">
      <b>{eAzi ? 'Fă asta întâi' : 'În ziua asta'}</b>
      <h3>{sfat.titlu}</h3>
      <p>{sfat.motiv}</p>
      {eAzi ? <div role="group" aria-label="Cum te simți azi?" className={styles.stari}><span>Cum te simți azi?</span>
        {STARI.map((nume, i) => <button key={nume} type="button" aria-pressed={i === stare} onClick={() => setSimte(i)}>{nume}</button>)}</div>
        : <button type="button" className={styles.laAzi} onClick={() => alege(AZI)}>Înapoi la azi</button>}
    </div>
  </div>;
}
