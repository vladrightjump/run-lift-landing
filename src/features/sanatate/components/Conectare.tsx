import { useState } from 'react';
import { Button } from '../../../shared/ui/Button';
import type { Sanatate } from '../data/useSanatate';
import sticla from './Sticla.module.css';
import styles from './Conectare.module.css';

/** Ce păstrăm și bifa. Schimbi textul, schimbi și `ACORD` din `data/api.ts`: cine a acceptat textul vechi îl vede pe cel nou. */
export function Acord({ titlu, buton, ocupat, trimite, renunta }: { titlu: string; buton: string; ocupat: boolean; trimite: () => void; renunta?: () => void }) {
  const [acord, setAcord] = useState(false);
  return <div className={`${sticla.panou} ${styles.acord}`}>
    <h3 className={sticla.titlu}>{titlu}</h3>
    <p>Run + Lift va păstra din contul tău COROS, pentru ultimele 90 de zile, somnul, pulsul, HRV, stresul, pașii, caloriile, încărcarea, recuperarea, nivelul de formă și antrenamentele cu turele lor. Nu păstrăm traseul GPS. Când te deconectezi, ștergem tot. <a href="/confidentialitate#ceas" target="_blank" rel="noopener">Citește politica de confidențialitate</a></p>
    <label className={styles.bifa}><input type="checkbox" checked={acord} onChange={(e) => setAcord(e.target.checked)} />Sunt de acord ca datele mele de sănătate să fie păstrate ca să le văd în cont.</label>
    <div className={styles.actiuni}>
      <Button compact size="large" disabled={!acord || ocupat} onClick={trimite}>{buton}</Button>
      {renunta && <Button compact variant="secondary" size="large" onClick={renunta}>Renunță</Button>}
    </div>
  </div>;
}

/** Alegerea ceasului, apoi acordul, abia apoi pagina mărcii. */
export function Conectare({ sursa, renunta }: { sursa: Sanatate; renunta?: () => void }) {
  const [ales, setAles] = useState(false);
  const pleaca = sursa.lucreaza === 'conectare';
  return <section>
    <h2 className={styles.titlu}>Ce ceas porți?</h2>
    <p className={styles.intro}>Îl conectezi o dată, apoi antrenamentele, caloriile și forma ta apar aici de câte ori intri. Le vezi doar tu.</p>
    <div className={styles.marci}>
      {([['COROS', 'Antrenamente, formă, calorii și somn'], ['Garmin', 'Încă nu se poate conecta'], ['Suunto', 'Încă nu se poate conecta']] as const).map(([nume, text]) =>
        <button key={nume} type="button" className={`${sticla.sticla} ${styles.marca}`} disabled={nume !== 'COROS'} aria-pressed={nume === 'COROS' && ales} onClick={() => setAles(true)}>
          <svg aria-hidden="true" width="64" height="64" viewBox="-32 -32 64 64"><circle r="27" /><circle r="27" pathLength="100" transform="rotate(-90)" /></svg>
          <span><strong>{nume}</strong><small>{text}</small></span>
        </button>)}
    </div>
    {ales && <Acord titlu="Acordul tău" buton={pleaca ? 'Se deschide COROS…' : 'Conectează COROS'} ocupat={pleaca} trimite={() => void sursa.conecteaza()} renunta={renunta} />}
  </section>;
}
