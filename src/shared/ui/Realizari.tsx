import { ziCuAn } from '../lib/formatare';
import type { Obtinuta, Realizare } from '../lib/realizari';
import { Insigna } from './Insigna';
import styles from './Realizari.module.css';

/** Câte se văd din prima; restul stau sub „Mai vechi". */
const LA_VEDERE = 6;

function Lista({ lista, nume }: { lista: (Realizare | Obtinuta)[]; nume: string }) {
  return <ul className={styles.lista} aria-label={nume}>{lista.map((r) => <li key={r.id}>
    <Insigna realizare={r} obtinuta={'data' in r} />
    <span>{r.nume}<small>{'data' in r ? <time dateTime={r.data}>{ziCuAn(r.data)}</time> : r.pana}</small></span>
  </li>)}</ul>;
}

/** Realizările unui om: cele obținute, cu ziua lor, apoi ce urmează. Aceeași listă în cont și în admin. */
export function Realizari({ obtinute, urmeaza, subtitlu: Subtitlu }: { obtinute: Obtinuta[]; urmeaza: Realizare[]; subtitlu: 'h3' | 'h4' }) {
  const vechi = obtinute.slice(LA_VEDERE);
  return <div className={styles.realizari} data-css="realizari">
    {obtinute.length > 0 && <Lista lista={obtinute.slice(0, LA_VEDERE)} nume="Obținute" />}
    {vechi.length > 0 && <details><summary>Mai vechi ({vechi.length})</summary><Lista lista={vechi} nume="Mai vechi" /></details>}
    {urmeaza.length > 0 && <><Subtitlu>Urmează</Subtitlu><Lista lista={urmeaza} nume="Urmează" /></>}
  </div>;
}
