import { useState } from 'react';
import { cuDe } from '../../../shared/lib/formatare';
import { Button } from '../../../shared/ui/Button';
import { TITLU_REZUMAT, type Rezumat as Sumar } from '../lib/rezumat';
import { ImagineRezumat } from './ImagineRezumat';
import kit from './Kit.module.css';
import styles from './Rezumat.module.css';

export function Rezumat({ sumar: { total, cifre }, prenume }: { sumar: Sumar; prenume: string }) {
  const [imagine, setImagine] = useState(false);
  return <section className={kit.sectiune} aria-label={TITLU_REZUMAT}><h2>{TITLU_REZUMAT}</h2>
    {!cifre ? <p>Ai venit la {total === 1 ? 'un antrenament' : cuDe(total, 'antrenamente')}.</p> : <>
      <p>Îl vezi doar tu.</p>
      <ul className={styles.cifre}>{cifre.map(({ valoare, text }) => <li key={text}><strong>{valoare}</strong><span>{text}</span></li>)}</ul>
      <Button compact onClick={() => setImagine(true)}>Fă o imagine</Button>
      {imagine && <ImagineRezumat cifre={cifre} prenume={prenume} onInchide={() => setImagine(false)} />}
    </>}
  </section>;
}
