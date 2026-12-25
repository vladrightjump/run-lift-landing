import { useState } from 'react';
import { Button } from '../../../shared/ui/Button';
import type { DateCeas } from '../data/api';
import type { Sanatate } from '../data/useSanatate';
import { MARCI, type Marca } from '../lib/marci';
import suprafete from './Suprafete.module.css';
import styles from './Conectare.module.css';

/** Ce păstrăm de la marca aleasă și bifa. `veche`: marca legată acum, ale cărei date pleacă. */
export function Acord({ marca, veche, titlu, buton, ocupat, trimite, renunta }: { marca: Marca; veche?: Marca; titlu: string; buton: string; ocupat: boolean; trimite: () => void; renunta?: () => void }) {
  const [acord, setAcord] = useState(false);
  return <div className={`${suprafete.panou} ${styles.acord}`}>
    <h3 className={suprafete.titlu}>{titlu}</h3>
    <p>Run + Lift va păstra din contul tău {MARCI[marca].nume}, pentru ultimele 90 de zile, {MARCI[marca].pastram}. Nu păstrăm traseul GPS. Când te deconectezi, ștergem tot. <a href="/confidentialitate#ceas" target="_blank" rel="noopener">Citește politica de confidențialitate</a></p>
    {veche && <p>Când {MARCI[marca].nume} e conectat, ștergem de aici datele aduse de la {MARCI[veche].nume}.</p>}
    <label className={styles.bifa}><input type="checkbox" checked={acord} onChange={(e) => setAcord(e.target.checked)} />Sunt de acord ca datele mele de sănătate să fie păstrate ca să le văd în cont.</label>
    <div className={styles.actiuni}>
      <Button compact size="large" disabled={!acord || ocupat} onClick={trimite}>{buton}</Button>
      {renunta && <Button compact variant="secondary" size="large" onClick={renunta}>Renunță</Button>}
    </div>
  </div>;
}

/** Alegerea ceasului, apoi acordul, abia apoi pagina mărcii. */
export function Conectare({ sursa, date, renunta }: { sursa: Sanatate; date: DateCeas; renunta?: () => void }) {
  const [aleasa, setAleasa] = useState<Marca>();
  const pleaca = sursa.lucreaza === 'conectare';
  return <section>
    <h2 className={styles.titlu}>Ce ceas porți?</h2>
    <p className={styles.intro}>Îl conectezi o dată, apoi antrenamentele, caloriile și forma ta apar aici de câte ori intri. Le vezi doar tu.</p>
    <div className={styles.marci}>
      {(Object.keys(MARCI) as Marca[]).map((marca) => {
        const deschisa = date.brands.includes(marca);
        return <button key={marca} type="button" className={`${suprafete.cutie} ${styles.marca}`} disabled={!deschisa} aria-pressed={marca === aleasa} onClick={() => setAleasa(marca)}>
          <svg aria-hidden="true" width="64" height="64" viewBox="-32 -32 64 64"><circle r="27" /><circle r="27" pathLength="100" transform="rotate(-90)" /></svg>
          <span><strong>{MARCI[marca].nume}</strong><small>{deschisa ? MARCI[marca].ofera : 'Încă nu se poate conecta'}</small></span>
        </button>;
      })}
    </div>
    {aleasa && <Acord key={aleasa} marca={aleasa} veche={date.link?.provider === aleasa ? undefined : date.link?.provider} titlu="Acordul tău" buton={pleaca ? `Se deschide ${MARCI[aleasa].nume}…` : `Conectează ${MARCI[aleasa].nume}`} ocupat={pleaca} trimite={() => void sursa.conecteaza(aleasa)} renunta={renunta} />}
  </section>;
}
