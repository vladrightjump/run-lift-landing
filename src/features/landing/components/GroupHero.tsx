import { useRef, type CSSProperties, type ReactNode } from 'react';
import { groupPhotos } from '../../../shared/content/groupHome';
import { intre01, useLaDerulare } from '../lib/miscare';
import { CULOARE_SUS } from '../lib/pista';
import styles from './GroupHero.module.css';

const ALERGARE = '/run-lift/tree-lined-group-run-wide';
const alt = groupPhotos.find(photo => photo.id === 'tree-lined-group-run')!.alt;
const BRAND = 'Run + Lift';

/** Fotografia se lărgește până la marginile ecranului și alunecă ușor în rama ei. */
const deschide = (rama: HTMLElement) => {
  const { top, height } = rama.getBoundingClientRect(), ecran = window.innerHeight;
  rama.style.setProperty('--deschis', intre01((ecran - top) / ecran).toFixed(3));
  rama.style.setProperty('--trecut', intre01((ecran - top) / (ecran + height)).toFixed(3));
};

/** Capul paginii: titlul, culoarele pistei și grupul în alergare; `children` e rezervarea de sub titlu. */
export function GroupHero({ heading, children }: { heading: string; children: ReactNode }) {
  const fotografie = useRef<HTMLDivElement>(null);
  useLaDerulare(fotografie, deschide);
  const lead = heading.endsWith(BRAND) ? heading.slice(0, -BRAND.length).trim() : '';
  return <div className={styles.hero}>
    <div className={styles.fundal} aria-hidden="true"><svg className={styles.culoare} viewBox="0 0 1440 1240" preserveAspectRatio="xMaxYMin slice">
      {CULOARE_SUS.map((d, i) => <path key={d} d={d} pathLength="1" className={styles.linie} style={{ '--i': i } as CSSProperties} />)}
      {[4, 2, 0].map((i) => <path key={i} d={CULOARE_SUS[i]} pathLength="100" className={styles.alergator} />)}
    </svg></div>
    <div className={styles.cadru}>
      <h1 className={styles.title}>{lead ? <>
        <span className={styles.rand}><span>{lead}</span></span>{' '}
        <span className={styles.rand}><span>Run <i className={styles.plus}>+</i> Lift</span></span>
      </> : <span className={styles.rand}><span>{heading}</span></span>}</h1>
      {children}
    </div>
    <div ref={fotografie} className={styles.fotografie}>
      <div className={styles.rama}>
        <img src={`${ALERGARE}.webp`} srcSet={`${ALERGARE}-small.webp 1000w, ${ALERGARE}.webp 2000w`} sizes="(max-width: 760px) 170vw, 112vw" width={2000} height={1538} alt={alt} fetchPriority="high" />
      </div>
    </div>
  </div>;
}
