import type { CSSProperties } from 'react';
import type { Realizare } from '../lib/realizari';
import styles from './Insigna.module.css';

const RAZA = 27;
/** Spațiul dintre două bucăți, din lungimea uneia. */
const GOL = 0.16;

/**
 * Insigna unei realizări: un tur de pistă în jurul cifrei. Obținută, e un disc de cerneală cu
 * turul întreg; în lucru, linia se oprește unde a ajuns omul, iar punctul portocaliu e el.
 * `noua` aleargă turul o dată, la apariție. Numele stă lângă ea, deci desenul e decorativ.
 */
export function Insigna({ realizare: r, obtinuta, noua = false }: {
  realizare: Pick<Realizare, 'semn' | 'facut' | 'din' | 'bucati'>; obtinuta: boolean; noua?: boolean;
}) {
  const cate = r.bucati ? r.din : 1;
  const plin = r.bucati ? 1 - GOL : 1;
  const parte = Math.min(1, r.facut / r.din);
  const cerc = { cx: 32, cy: 32, r: RAZA, transform: 'rotate(-90 32 32)' };
  return <svg className={styles.insigna} viewBox="0 0 64 64" aria-hidden="true" data-css="insigna" data-obtinuta={obtinuta} data-noua={noua || undefined}>
    {obtinuta && <circle className={styles.disc} cx="32" cy="32" r="21.5" />}
    {/* Fiecare bucată își are locul ei pe tur; `--i` spune când ajunge alergătorul la ea. */}
    {Array.from({ length: cate }, (_, i) => <circle key={i} {...cerc} className={styles.linie} data-plina={r.bucati ? i < r.facut : obtinuta}
      pathLength={cate} strokeDasharray={r.bucati ? `${plin} ${cate - plin}` : undefined} strokeDashoffset={-i - (r.bucati ? GOL / 2 : 0)}
      style={{ '--i': i / cate } as CSSProperties} />)}
    {!r.bucati && !obtinuta && parte > 0 && <circle {...cerc} className={styles.linie} data-plina="true" pathLength={1} strokeDasharray={`${parte} 1`} />}
    {(!obtinuta || noua) && <circle className={styles.alergator} cx="32" cy={32 - RAZA} r="4.5" transform={`rotate(${parte * 360} 32 32)`} />}
    <text x="32" y="32" textAnchor="middle" dominantBaseline="central" data-lung={r.semn.length > 2}>{r.semn}</text>
  </svg>;
}
