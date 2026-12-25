import { useMemo, useRef, useState, type MouseEvent, type PointerEvent } from 'react';
import { oraLaChisinau } from '../../../shared/lib/formatare';
import { felie, LATURA, liniute, oraDinPunct, peCadran, punct } from '../../../shared/lib/inel';
import { ceasul, descrie, litera, minutulZilei, nrZilei, ziuaDePornire, type Zi } from '../lib/saptamana';
import { EventActions } from './EventCard';
import { useArc } from './useArc';
import type { EvenimentPublic } from './useEveniment';
import styles from './WeekDial.module.css';

/** Cât ține o zi pe inel: un tur are 24 de unități. */
const ZI = 24 / 7;
const LINIUTE = liniute(56, 189, 193), LINIUTE_MARI = liniute(7, 185, 195);
const zona = (z: Zi) => felie(140, 180, z.i * ZI + 0.02, (z.i + 1) * ZI - 0.02);
const ora = (i: number, minut: number) => { const h = (i + minut / 1440) * ZI; return felie(136, 184, h - 0.2, h + 0.2); };
const unde = (z: Zi) => { const minut = z.urmeaza && minutulZilei(z); return z.i + (minut === null ? 0.5 : minut / 1440); };

/** Săptămâna grupului pe un cadran cu șapte zile, cu o lupă pe care o tragi sau o muți din săgeți. */
export function WeekDial({ zile, acum, program, eveniment }: { zile: Zi[]; acum: number; program: string; eveniment: EvenimentPublic | null }) {
  const [aleasa, alege] = useState<string | null>(null);
  const gasita = zile.findIndex((z) => z.iso === aleasa);
  const ales = gasita < 0 ? ziuaDePornire(zile) : gasita;
  const { loc, trage, lasa } = useArc(unde(zile[ales]), 7);
  const fata = useRef<HTMLDivElement>(null);
  const tine = useRef(false);
  const desen = useMemo(() => ({
    libere: zile.filter((z) => !z.grup && !z.eveniment).map(zona).join(''),
    grup: zile.filter((z) => z.grup && !z.eveniment).map(zona).join(''),
    eveniment: zile.filter((z) => z.eveniment).map(zona).join(''),
    oreGrup: zile.map((z) => z.grup ? ora(z.i, z.grup.minut) : '').join(''),
    oraEveniment: zile.map((z) => z.eveniment ? ora(z.i, z.eveniment.minut) : '').join(''),
  }), [zile]);

  const text = descrie(zile, ales, acum, program), urmeaza = zile.filter((z) => z.urmeaza);
  const centru = punct(160, loc * ZI), [lx, ly] = centru, inceput = oraLaChisinau(acum) / 7;

  const laPunct = (e: MouseEvent, sub: boolean) => {
    const c = fata.current!.getBoundingClientRect();
    const h = oraDinPunct(e.clientX - c.left - c.width / 2, e.clientY - c.top - c.height / 2, c.width);
    if (h === null) return;
    if (sub) trage(h / ZI);
    alege(zile[Math.min(6, Math.floor(h / ZI))].iso);
  };
  const prinde = (e: PointerEvent) => { tine.current = true; e.currentTarget.setPointerCapture?.(e.pointerId); };
  const elibereaza = () => { tine.current = false; lasa(); };

  return <section className={styles.saptamana} aria-label="Săptămâna grupului">
    <div className={styles.cadru}>
      <div ref={fata} className={styles.cadran} data-plin={zile[ales].urmeaza !== null}
        onPointerDown={(e) => { if (e.pointerType !== 'touch' && !e.button) { prinde(e); laPunct(e, false); } }}
        onPointerMove={(e) => { if (!tine.current) return; if (e.buttons) laPunct(e, true); else elibereaza(); }}
        onPointerUp={elibereaza} onPointerCancel={elibereaza} onClick={(e) => laPunct(e, false)}>
        <div aria-hidden="true" className={styles.disc} />
        <div aria-hidden="true" className={styles.miez} />
        <svg aria-hidden="true" className={styles.desen} viewBox={`${-LATURA / 2} ${-LATURA / 2} ${LATURA} ${LATURA}`}>
          <defs>
            <clipPath id="saptamana-taie"><circle cx={lx} cy={ly} r="34" /></clipPath>
            <linearGradient id="saptamana-luciu" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff" stopOpacity=".95" /><stop offset=".45" stopColor="#fff" stopOpacity=".18" /><stop offset="1" stopColor="var(--color-accent-hover)" stopOpacity=".8" /></linearGradient>
          </defs>
          <g id="saptamana-fata">
            <path d={desen.libere} className={styles.libere} /><path d={desen.grup} className={styles.grup} /><path d={desen.eveniment} className={styles.eveniment} />
            <path d={desen.oreGrup} className={styles.oreGrup} /><path d={desen.oraEveniment} className={styles.oraEveniment} />
            <path d={LINIUTE} className={styles.liniute} /><path d={LINIUTE_MARI} className={styles.mari} />
          </g>
          <circle r="86" className={styles.cerc} />
          <path d={`M${punct(139, inceput)}L${punct(184, inceput)}`} className={styles.acum} />
          <g clipPath="url(#saptamana-taie)"><circle cx={lx} cy={ly} r="34" className={styles.fundLupa} /><use href="#saptamana-fata" transform={`translate(${lx} ${ly}) scale(1.4) translate(${-lx} ${-ly})`} /></g>
          <circle cx={lx} cy={ly} r="34" fill="none" stroke="url(#saptamana-luciu)" strokeWidth="3.5" />
          <path d={`M${lx - 21} ${ly - 13}A25 25 0 0 1 ${lx - 4} ${ly - 24.6}`} className={styles.reflex} />
        </svg>
        {zile.map((z) => <span key={z.iso} aria-hidden="true" className={styles.zi} data-aleasa={z.i === ales} data-grup={z.grup !== null && z.urmeaza === 'grup'} style={peCadran(punct(112, (z.i + 0.5) * ZI))}>{litera(z)}<b>{nrZilei(z)}</b></span>)}
        <div aria-hidden="true" className={styles.mijloc}><b>{text.zi}</b><strong>{text.cifra}</strong><span>{text.peste}</span></div>
        <input className={styles.tasta} type="range" min="0" max="6" step="1" value={ales} aria-label="Ziua de pe cadran" aria-valuetext={text.data}
          onChange={(e) => alege(zile[Number(e.target.value)].iso)} />
        <div aria-hidden="true" className={styles.maner} style={peCadran(centru)} onPointerDown={(e) => { e.stopPropagation(); if (!e.button) prinde(e); }} />
      </div>
      <p className={styles.legenda}>
        {zile.some((z) => z.grup) && <span><i />antrenament în grup</span>}
        {zile.some((z) => z.eveniment) && <span data-eveniment=""><i />eveniment</span>}
      </p>
    </div>
    <div>
      <div className={styles.text} aria-live="polite">
        <p className={styles.data}>{text.data}</p>
        <h2>{text.titlu}</h2>
        {zile[ales].urmeaza === 'eveniment' && eveniment ? <EventActions eveniment={eveniment} /> : text.text && <p>{text.text}</p>}
      </div>
      {urmeaza.length > 1 && <div className={styles.urmeaza} role="group" aria-label="Ce urmează">
        {urmeaza.map((z) => <button key={z.iso} type="button" className={styles.clipa} aria-pressed={z.i === ales} onClick={() => alege(z.iso)}>
          <time dateTime={`${z.iso}T${ceasul(minutulZilei(z)!)}`}>{ceasul(minutulZilei(z)!)}</time><span>{descrie(zile, z.i, acum, program).scurt}</span>
        </button>)}
      </div>}
    </div>
  </section>;
}
