import { useEffect, useRef } from 'react';
import { animate } from 'motion/mini';
import { useCountUp } from '../../../shared/lib/useCountUp';
import type { Panou } from '../data/usePanou';
import type { Progres } from '../../../shared/lib/prezente';
import { ConectareTelegram } from './ConectareTelegram';
import ascuns from '../../../shared/ui/Ascuns.module.css';
import kit from './Kit.module.css';
import styles from './CardProgres.module.css';

const RAZA = 52;
const CERC = 2 * Math.PI * RAZA;

/** Inelul lunii. Se umple o singură dată, la prima afișare; apoi doar urmează cifra. */
function InelLuna({ facute, tinta }: { facute: number; tinta: number }) {
  const arc = useRef<SVGCircleElement>(null);
  const umplut = useRef(false);
  const rest = CERC * (1 - Math.min(1, facute / tinta));
  const numar = useCountUp(facute);
  useEffect(() => {
    const el = arc.current;
    if (!el || umplut.current) return;
    umplut.current = true;
    if (typeof el.animate !== 'function' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    animate(el, { strokeDashoffset: [CERC, rest] }, { duration: 0.9, ease: 'easeOut' });
  }, [rest]);
  return <svg className={styles.inel} viewBox="0 0 120 120" role="img" aria-label={`${facute} din ${tinta} antrenamente luna asta`}>
    <circle cx="60" cy="60" r={RAZA} />
    <circle ref={arc} cx="60" cy="60" r={RAZA} strokeDasharray={CERC} style={{ strokeDashoffset: rest }} transform="rotate(-90 60 60)" />
    <text x="60" y="60" textAnchor="middle" dominantBaseline="central">{numar ?? 0}/{tinta}</text>
  </svg>;
}

function Cifra({ valoare, text }: { valoare: number; text: string }) {
  const numar = useCountUp(valoare);
  return <p className={styles.cifra}><strong aria-hidden="true">{numar ?? 0}</strong><span aria-hidden="true">{text}</span>
    <span className={ascuns.ascuns}>{valoare} {text}</span></p>;
}

/** `conectare` lipsește când butonul e deja în cardul de deasupra. */
export function CardProgres({ sursa, cifre, conectare = true }: { sursa: Panou; cifre?: Progres; conectare?: boolean }) {
  const panou = sursa.panou!;
  return <section className={kit.sectiune} aria-label="Progresul meu"><h2>Progresul meu</h2>
    {!cifre ? <div className={styles.gol}><p>Antrenamentele tale sunt numărate în grupul de Telegram. Conectează-l și vezi aici luna, seria și realizările.</p>
        {conectare && <ConectareTelegram sursa={sursa} text="Conectează Telegram" />}</div>
      : !cifre.total ? <p>Primul antrenament confirmat pornește numărătoarea. Apasă „Vin” și ne vedem acolo.</p>
      : <div className={styles.randuri}>
        <InelLuna facute={cifre.luna} tinta={panou.goal} />
        <Cifra valoare={cifre.total} text={cifre.total === 1 ? 'antrenament' : 'antrenamente'} />
        <Cifra valoare={cifre.serie} text={cifre.serie === 1 ? 'săptămână la rând' : 'săptămâni la rând'} />
      </div>}
  </section>;
}
