import { useState } from 'react';
import type { Panou } from '../data/usePanou';
import kit from './Kit.module.css';
import styles from './Obiectiv.module.css';

export function Obiectiv({ sursa }: { sursa: Panou }) {
  const [eroare, setEroare] = useState(false);
  const goal = sursa.panou!.goal;
  const pune = async (nou: number) => {
    setEroare(false);
    try { await sursa.trimite('dash_goal', { goal: nou }); } catch { setEroare(true); }
  };
  const ocupat = sursa.ocupat === 'dash_goal';
  return <div>
    <div className={styles.rand} role="group" aria-label="Obiectivul lunii">
      <span>Obiectivul lunii</span>
      <button type="button" className={kit.buton} aria-label="Scade obiectivul" disabled={ocupat || goal <= 1} onClick={() => void pune(goal - 1)}>−</button>
      <output>{goal}</output>
      <button type="button" className={kit.buton} aria-label="Crește obiectivul" disabled={ocupat || goal >= 31} onClick={() => void pune(goal + 1)}>+</button>
    </div>
    {eroare && <p role="alert" className={kit.eroare}>Obiectivul nu a fost salvat. Încearcă din nou.</p>}
  </div>;
}
