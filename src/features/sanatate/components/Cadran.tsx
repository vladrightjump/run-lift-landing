import { useMemo, useRef, type CSSProperties, type MouseEvent, type PointerEvent } from 'react';
import { cadran, LATURA, LINIUTE, LINIUTE_MARI, opresteLa, oraDinPunct, punct, razaPuls } from '../lib/cadran';
import { ceas } from '../lib/text';
import { clipa, oraDePornire, type Zi } from '../lib/zile';
import sticla from './Sticla.module.css';
import styles from './Cadran.module.css';
import { useLupa } from './useLupa';

const PASI = 288;
const ORE = [['00', 50, 18.4], ['06', 81.8, 50], ['12', 50, 81.6], ['18', 18.2, 50]] as const;
const FAZE = { deep: ['somn adânc', '--sn-adanc'], rem: ['REM', '--sn-rem'], light: ['somn ușor', '--sn-somn'] } as const;

/** Ziua pe un cadran de 24 de ore, cu o lupă pe care o tragi sau o muți din săgeți. `acum` e ora de azi, `null` la zilele trecute. */
export function Cadran({ zi, acum }: { zi: Zi; acum: number | null }) {
  const desen = useMemo(() => cadran(zi), [zi]);
  // Datele pot veni după ce ziua e deja aleasă: atunci lupa pornește din nou spre ele.
  const [ora, muta] = useLupa(`${zi.iso} ${!!zi.inima} ${zi.antr.length}`, oraDePornire(zi, acum));
  const fata = useRef<HTMLDivElement>(null);
  const trage = useRef(false);

  const h = Math.min(ora, 23.99), { bpm, ce } = clipa(zi, h);
  const [lx, ly] = punct(160, h);
  const [px, py] = punct(razaPuls(bpm ?? 0), h);
  const lupa = { left: `${(lx + LATURA / 2) / LATURA * 100}%`, top: `${(ly + LATURA / 2) / LATURA * 100}%` };

  const laPunct = (e: MouseEvent) => {
    const c = fata.current!.getBoundingClientRect();
    const noua = oraDinPunct(e.clientX - c.left - c.width / 2, e.clientY - c.top - c.height / 2, c.width);
    if (noua !== null) muta(opresteLa(noua, acum ?? 24));
  };
  const prinde = (e: PointerEvent) => {
    trage.current = true;
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };
  const legenda = [
    ...(['deep', 'rem', 'light'] as const).filter((f) => zi.somnPeCadran.some(([, , x]) => x === f)).map((f) => FAZE[f]),
    ...(zi.somnPeCadran.some(([, , f]) => f === null) ? [['somn', '--sn-somn'] as const] : []),
    ...zi.antr.map((a) => [a.nume, a.grup ? '--color-text' : '--sn-alta'] as const),
  ];
  return <div className={styles.cadru}>
    <div ref={fata} className={styles.cadran} data-css="cadran"
      onPointerDown={(e) => { if (e.pointerType !== 'touch') { prinde(e); laPunct(e); } }}
      onPointerMove={(e) => { if (trage.current) laPunct(e); }}
      onPointerUp={() => { trage.current = false; }} onPointerCancel={() => { trage.current = false; }} onClick={laPunct}>
      <div aria-hidden="true" className={`${sticla.sticla} ${styles.disc}`} />
      {bpm !== null && <div aria-hidden="true" className={styles.bate} style={{ animationDuration: `${(60 / (Math.round(bpm / 8) * 8)).toFixed(2)}s` }} />}
      <svg aria-hidden="true" className={styles.desen} viewBox={`${-LATURA / 2} ${-LATURA / 2} ${LATURA} ${LATURA}`}>
        <defs>
          <clipPath id="cadran-taie"><circle cx={lx} cy={ly} r="31" /></clipPath>
          <linearGradient id="cadran-luciu" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff" stopOpacity=".95" /><stop offset=".45" stopColor="#fff" stopOpacity=".18" /><stop offset="1" stopColor="var(--color-accent-hover)" stopOpacity=".8" /></linearGradient>
        </defs>
        <g id="cadran-fata">
          <circle r="160" className={styles.pista} />
          <path d={LINIUTE} className={styles.liniute} /><path d={LINIUTE_MARI} className={styles.mari} />
          <path d={desen.usor} className={styles.usor} /><path d={desen.rem} className={styles.rem} /><path d={desen.adanc} className={styles.adanc} />
          <path d={desen.alte} className={styles.alte} /><path d={desen.grup} className={styles.grup} />
          <circle r="88" className={styles.cerc} />
          <path d={desen.plin} className={styles.plin} /><path d={desen.inima} className={styles.inima} />
        </g>
        <path d={`M${punct(62, h)}L${punct(129, h)}`} className={styles.ac} />
        {bpm !== null && <circle cx={px} cy={py} r="6" className={styles.varf} />}
        <g clipPath="url(#cadran-taie)"><circle cx={lx} cy={ly} r="31" className={styles.fundLupa} /><use href="#cadran-fata" transform={`translate(${lx} ${ly}) scale(1.4) translate(${-lx} ${-ly})`} /></g>
        <circle cx={lx} cy={ly} r="31" fill="none" stroke="url(#cadran-luciu)" strokeWidth="3.5" />
        <path d={`M${lx - 20} ${ly - 12}A23 23 0 0 1 ${lx - 4} ${ly - 22.6}`} className={styles.reflex} />
      </svg>
      {ORE.map(([text, left, top]) => <span key={text} aria-hidden="true" className={styles.ora} data-sub-lupa={Math.abs((h - Number(text) + 36) % 24 - 12) < 1.1} style={{ left: `${left}%`, top: `${top}%` }}>{text}</span>)}
      <div aria-hidden="true" className={styles.mijloc}>
        {bpm !== null && <b>{acum !== null && Math.abs(h - acum) < 0.02 ? 'Acum, ' : ''}{ceas(h)}</b>}
        {bpm === null ? <strong data-ceas="">{ceas(h)}</strong> : <strong>{bpm}</strong>}
        <span>{bpm === null ? ce : `bpm, ${ce}`}</span>
      </div>
      <input className={styles.tasta} type="range" min="0" max={PASI - 1} step="1" value={Math.min(PASI - 1, Math.floor(h * PASI / 24))}
        aria-label="Ora de pe cadran" aria-valuetext={`${ceas(h)}, ${bpm === null ? '' : `puls ${bpm}, `}${ce}`}
        onChange={(e) => muta(Math.min(Number(e.target.value) * 24 / PASI, acum ?? 24))} />
      <div aria-hidden="true" className={styles.maner} style={lupa} data-css="cadran-lupa" onPointerDown={(e) => { e.stopPropagation(); prinde(e); }} />
    </div>
    {!!legenda.length && <div className={`${sticla.legenda} ${styles.legenda}`}>
      {legenda.map(([nume, culoare], i) => <span key={i}><i style={{ '--culoare': `var(${culoare})` } as CSSProperties} />{nume}</span>)}
    </div>}
  </div>;
}
