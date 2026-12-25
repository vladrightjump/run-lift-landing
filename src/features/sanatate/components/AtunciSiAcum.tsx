import { useState, type CSSProperties } from 'react';
import { axa, type Antrenament, type Zi } from '../lib/zile';
import { km, ziData } from '../lib/text';
import { Grafic } from './Grafic';
import suprafete from './Suprafete.module.css';
import styles from './Miscare.module.css';

/** Pulsul minut cu minut la două antrenamente Run + Lift: cel ales și cel mai vechi dintre ultimele opt. */
export function AtunciSiAcum({ zile }: { zile: Zi[] }) {
  const [ales, setAles] = useState<string>();
  const [minut, setMinut] = useState(30);
  const toate = zile.flatMap((z) => z.antr).filter((a) => a.grup && a.inima?.some((v) => v !== null)).slice(-8);
  if (toate.length < 2) return <section className={suprafete.panou}><h2 className={suprafete.titlu}>Run + Lift, atunci și acum</h2>
    <p className={suprafete.sub}>Apare după două antrenamente Run + Lift făcute cu ceasul la mână.</p></section>;

  const acum = toate.find((a) => a.id === ales) ?? toate[toate.length - 1];
  const atunci = toate[0] === acum ? toate[1] : toate[0];
  const data = (a: Antrenament) => ziData(zile[a.i]);
  const spune = (a: Antrenament) => [a.km && km(a.km), a.bpm && `puls mediu ${a.bpm}`].filter(Boolean).join(' cu ') || `${a.minute} min`;
  const lung = Math.min(90, Math.max(acum.inima!.length, atunci.inima!.length));
  const sir = (a: Antrenament) => Array.from({ length: lung }, (_, m) => a.inima![m] ?? null);
  const [A, B] = [sir(acum), sir(atunci)], m = Math.min(minut, lung - 1);
  const puls = (v: number | null) => v === null ? 'fără puls' : v;
  return <section className={suprafete.panou}><h2 className={suprafete.titlu}>Run + Lift, atunci și acum</h2>
    <p className={suprafete.sub}>Pe {data(acum)} ai făcut {spune(acum)}. Pe {data(atunci)}, {spune(atunci)}.</p>
    <div role="group" aria-label="Alege antrenamentul" className={styles.alegeri}>{toate.map((a) =>
      <button key={a.id} type="button" className={styles.alegere} aria-pressed={a === acum} aria-label={`${data(a)}, ${spune(a)}`} onClick={() => setAles(a.id)}>
        <strong>{a.km ? km(a.km) : `${a.minute} min`}</strong><span>{data(a)}</span></button>)}</div>
    <div className={`${suprafete.legenda} ${styles.fata}`}>
      <span><i style={{ '--culoare': 'var(--color-accent)' } as CSSProperties} />{data(acum)}: <b>{puls(A[m])}</b></span>
      <span><i style={{ '--culoare': 'var(--sn-alta)' } as CSSProperties} />{data(atunci)}: <b>{puls(B[m])}</b></span>
      <b>minutul {m}</b></div>
    <Grafic axa={axa([...A, ...B].filter((v) => v !== null), 20)} linii={[{ valori: B }, { valori: A, lime: true }]} treapta={String} ales={m} muta={setMinut}
      eticheta="Minutul din antrenament" citit={`minutul ${m}, puls ${puls(A[m])} față de ${puls(B[m])}`} etichete={['start', `minutul ${Math.round(lung / 2)}`, `minutul ${lung - 1}`]} />
  </section>;
}
