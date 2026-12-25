import { useId, useRef, useState, type CSSProperties } from 'react';
import { PlusIcon } from '@phosphor-icons/react/Plus';
import type { GroupSettings } from '../../../shared/content/groupHome';
import { intre01, useAparut, useLaDerulare } from '../lib/miscare';
import styles from './AboutGroup.module.css';

const TEME = [
  { camp: 'visit', nume: 'Prima vizită' },
  { camp: 'approach', nume: 'Cum ne antrenăm' },
  { camp: 'story', nume: 'Povestea noastră' },
] as const;
const nr = (i: number) => ({ '--i': i }) as CSSProperties;

/** Câte cuvinte din introducere sunt aprinse: niciunul când intră în ecran, toate când ajunge spre mijlocul lui. */
const aprinde = (text: HTMLElement) => {
  const { top, height } = text.getBoundingClientRect(), ecran = window.innerHeight;
  text.style.setProperty('--aprinse', (intre01((ecran * 0.86 - top) / (ecran * 0.34 + height)) * text.childElementCount).toFixed(2));
};

/** Grupul pe scurt: introducerea și trei panouri, din care unul singur e deschis. */
export function AboutGroup({ settings }: { settings: GroupSettings }) {
  const [deschis, deschide] = useState<number | null>(0);
  const { loc, aparut } = useAparut<HTMLElement>();
  const intro = useRef<HTMLParagraphElement>(null);
  useLaDerulare(intro, aprinde);
  const id = useId();
  return <section ref={loc} className={styles.despre} id="despre-noi" aria-label="Despre noi" data-aparut={aparut}>
    {/* Bucățile de la numere impare sunt spațiile și rândurile noi scrise în admin. */}
    <p ref={intro} className={styles.intro}>{settings.intro.split(/(\s+)/).map((bucata, i) =>
      i % 2 ? bucata : <span key={i} className={styles.cuvant} style={nr(i / 2)}>{bucata}</span>)}</p>
    <div>
      {TEME.map(({ camp, nume }, i) => <div key={camp} className={styles.panou} data-deschis={i === deschis} style={nr(i)}>
        <h2><button type="button" id={`${id}-${camp}`} aria-expanded={i === deschis} aria-controls={`${id}-${camp}-text`} onClick={() => deschide(i === deschis ? null : i)}>
          {nume}<span aria-hidden="true" className={styles.semn}><PlusIcon /></span>
        </button></h2>
        <div className={styles.rand} id={`${id}-${camp}-text`} role="region" aria-labelledby={`${id}-${camp}`}><div><p>{settings[camp]}</p></div></div>
      </div>)}
    </div>
  </section>;
}
