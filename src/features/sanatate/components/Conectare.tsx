import { useState } from 'react';
import { Button } from '../../../shared/ui/Button';
import type { Sanatate } from '../data/useSanatate';
import sticla from './Sticla.module.css';
import styles from './Conectare.module.css';

/** Alegerea ceasului, apoi acordul, abia apoi pagina mărcii. Schimbi textul acordului, schimbi și `ACORD` din `data/api.ts`. */
export function Conectare({ sursa, renunta }: { sursa: Sanatate; renunta?: () => void }) {
  const [ales, setAles] = useState(false);
  const [acord, setAcord] = useState(false);
  const pleaca = sursa.lucreaza === 'conectare';
  return <section>
    <h2 className={styles.titlu}>Ce ceas porți?</h2>
    <p className={styles.intro}>Îl conectezi o dată, apoi somnul, pulsul și antrenamentele apar aici de câte ori intri. Le vezi doar tu.</p>
    <div className={styles.marci}>
      {([['COROS', 'Somn, puls, HRV și antrenamente'], ['Garmin', 'Încă nu se poate conecta'], ['Suunto', 'Încă nu se poate conecta']] as const).map(([nume, text]) =>
        <button key={nume} type="button" className={`${sticla.sticla} ${styles.marca}`} disabled={nume !== 'COROS'} aria-pressed={nume === 'COROS' && ales} onClick={() => setAles(true)}>
          <svg aria-hidden="true" width="64" height="64" viewBox="-32 -32 64 64"><circle r="27" /><circle r="27" pathLength="100" transform="rotate(-90)" /></svg>
          <span><strong>{nume}</strong><small>{text}</small></span>
        </button>)}
    </div>
    {ales && <div className={`${sticla.panou} ${styles.acord}`}>
      <h3 className={sticla.titlu}>Acordul tău</h3>
      <p>Run + Lift va păstra din contul tău COROS somnul, pulsul din timpul zilei, pulsul în repaus, HRV și antrenamentele din ultimele 90 de zile. Nu păstrăm traseul GPS. Când te deconectezi, ștergem tot.</p>
      <label className={styles.bifa}><input type="checkbox" checked={acord} onChange={(e) => setAcord(e.target.checked)} />Sunt de acord ca datele mele de sănătate să fie păstrate ca să le văd în cont.</label>
      <div className={styles.actiuni}>
        <Button compact size="large" disabled={!acord || pleaca} onClick={() => void sursa.conecteaza()}>{pleaca ? 'Se deschide COROS…' : 'Conectează COROS'}</Button>
        {renunta && <Button compact variant="secondary" size="large" onClick={renunta}>Renunță</Button>}
      </div>
    </div>}
  </section>;
}
