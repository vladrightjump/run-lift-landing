import { useState } from 'react';
import type { Portal } from '../../../shared/lib/member';
import { aziLaChisinau } from '../../../shared/lib/formatare';
import { ziCuAn } from '../lib/date';
import { Button } from '../../../shared/ui/Button';
import kit from './Kit.module.css';
import styles from './JurnalOnline.module.css';

const PREVIZUALIZARE = 5;

export function JurnalOnline({ history }: { history: Portal['history'] }) {
  const [tot, setTot] = useState(false);
  const finalizate = history.filter((row) => row.done).length;
  return <section className={kit.sectiune}><h2>Antrenamente online</h2>
    <Button compact variant="link" href="/antrenamente-online">Deschide programul →</Button>
    {!history.length ? <p>Salvează un antrenament în jurnal pentru a-l vedea aici.</p> : <>
      <p>Antrenamente finalizate · {finalizate} din {history.length}{history.length === 200 && ' (ultimele 200 de înregistrări)'}</p>
      {(tot ? history : history.slice(0, PREVIZUALIZARE)).map((row, i) => <details className={styles.intrare} key={i}>
        <summary><span>{ziCuAn(aziLaChisinau(Date.parse(row.logged_at)))} · {row.title}</span>
          <span className={kit.pill} data-tone={row.done ? 'ok' : 'wait'}>{row.done ? 'Finalizat' : 'În lucru'}</span></summary>
        <p>{row.effort && 'Efort ' + row.effort + '/5 · '}{row.note || 'Fără observații'}</p>
      </details>)}
      {history.length > PREVIZUALIZARE && <Button compact variant="secondary" size="small" aria-expanded={tot} onClick={() => setTot(!tot)}>
        {tot ? 'Arată mai puțin' : `Arată tot istoricul (${history.length})`}</Button>}
    </>}
  </section>;
}
