import { useState, type CSSProperties } from 'react';
import { ArrowRightIcon } from '@phosphor-icons/react/ArrowRight';
import { useNow } from '../../../shared/lib/useNow';
import { Button } from '../../../shared/ui/Button';
import { useAparut } from '../lib/miscare';
import { culoar, locul, PISTA_INALTA, PISTA_LATA, type Pista } from '../lib/pista';
import { dataZilei, descrie, eticheta, ramas, ziuaDePornire, type Zi } from '../lib/saptamana';
import type { EvenimentPublic } from './useEveniment';
import styles from './WeekTrack.module.css';

const ZILE = [0, 1, 2, 3, 4, 5, 6];
/** Alergătorul merge pe marginea dinăuntru, ca butoanele zilelor să nu-l acopere. */
const forma = (pista: Pista, clasa: string, peste = 0) => {
  const spre = pista.lat / 2 + peste;
  return { ...pista, clasa, mijloc: culoar(pista), linii: [0.5, 0.25, 0, -0.25, -0.5].map((x) => culoar(pista, x * pista.lat)), inauntru: culoar(pista, spre), zile: ZILE.map((i) => locul(pista, i, spre)) };
};
const FORME = [forma(PISTA_LATA, styles.lata), forma(PISTA_INALTA, styles.inalta, 10)];
const [LATA, INALTA] = FORME;

/** Culoarele pistei, banda parcursă până la ziua aleasă și alergătorul: o liniuță de lungime zero, cu capete rotunde. */
function Desen({ f, zi }: { f: typeof LATA; zi: number }) {
  const { tur, alergator } = f.zile[zi];
  return <svg aria-hidden="true" className={`${styles.desen} ${f.clasa}`} viewBox={`0 0 ${f.latime} ${f.inaltime}`}>
    <path d={f.mijloc} className={styles.parcurs} strokeWidth={f.lat} pathLength="100" style={{ strokeDasharray: `0 ${f.zile[0].tur} ${tur - f.zile[0].tur} 100` }} />
    {f.linii.map((d, i) => <path key={d} d={d} className={styles.linie} pathLength="1" style={{ '--i': i } as CSSProperties} />)}
    <path d={f.inauntru} className={styles.alergator} strokeWidth={f.lat * 0.27} pathLength="100" style={{ strokeDashoffset: -alergator }} />
  </svg>;
}

/** Secundele se schimbă doar aici; restul pistei nu se redesenează odată cu ele. */
function Numaratoare({ pana }: { pana: number }) {
  return <strong role="timer">{ramas(pana - useNow(1000))}</strong>;
}

/** Săptămâna grupului ca un tur de pistă: șapte zile pe margine, iar ziua aleasă, pe larg, în mijloc. */
export function WeekTrack({ zile, eveniment, loc, programUrl, rezervare }: {
  zile: Zi[]; eveniment: EvenimentPublic | null;
  /** Unde se țin antrenamentele, când botul nu spune alt loc. */
  loc: string;
  programUrl: string; rezervare: string | null;
}) {
  const [aleasa, alege] = useState<string | null>(null);
  // Alergătorul pornește din ziua de azi când pista ajunge pe ecran; fără mișcare, stă de la început la ziua aleasă.
  const { loc: traseu, aparut: pornit } = useAparut<HTMLDivElement>();
  const gasita = zile.findIndex((z) => z.iso === aleasa);
  const ales = gasita < 0 ? ziuaDePornire(zile) : gasita;
  const z = zile[ales], text = descrie(zile, ales);
  const laEveniment = z.urmeaza === 'eveniment' ? eveniment : null;
  const detalii = laEveniment?.detalii ?? text.detalii;
  const buton = laEveniment ? laEveniment.inscriere && { href: '/inscriere', text: 'Înscrie-te la eveniment' }
    : z.urmeaza ? rezervare && { href: rezervare, text: 'Rezervă primul antrenament' }
      : programUrl && { href: programUrl, text: 'Vezi programul online' };

  const loculZilei = (i: number) => {
    const { [i]: a } = LATA.zile, { [i]: b } = INALTA.zile;
    return { '--x': `${a.x}%`, '--y': `${a.y}%`, '--x-inalta': `${b.x}%`, '--y-inalta': `${b.y}%`, '--i': i } as CSSProperties;
  };

  return <section className={styles.saptamana} aria-label="Săptămâna grupului" data-pornit={pornit}>
    <div ref={traseu} className={styles.traseu} role="group" aria-label="Alege ziua">
      {FORME.map((f) => <Desen key={f.clasa} f={f} zi={pornit ? ales : 0} />)}
      {zile.map((zi) => {
        const { sus, jos } = eticheta(zi);
        return <button key={zi.iso} type="button" className={styles.zi} data-liber={!zi.urmeaza || undefined} aria-pressed={zi.i === ales} aria-label={dataZilei(zi)}
          style={loculZilei(zi.i)} onClick={() => alege(zi.iso)}>
          <span>{sus}</span><b>{jos}</b>
        </button>;
      })}
      <span aria-hidden="true" className={styles.puls} style={loculZilei(ales)} />
    </div>
    <div className={styles.mijloc}>
      <div aria-live="polite" className={styles.anunt}>{/* Cheia reia intrarea textului la fiecare zi aleasă. */}<div key={z.iso} className={styles.text}>
        <p className={styles.data}>{text.data}</p>
        <h2>{text.titlu}</h2>
        {laEveniment ? <p><a href={laEveniment.harta} target="_blank" rel="noopener noreferrer">{laEveniment.loc}</a></p>
          : z.urmeaza ? <p>{z.grup?.loc || loc}</p>
            : programUrl && <p>Te poți antrena singur, după programul online</p>}
        {detalii.length > 0 && <ul className={styles.detalii} role="list">{detalii.map((d) => <li key={d}>{d}</li>)}</ul>}
        {laEveniment && !laEveniment.inscriere && <p>Înscrierile s-au închis.</p>}
      </div></div>
      {laEveniment?.inCurs ? <p className={styles.ceas}>Evenimentul e în desfășurare <strong>Acum</strong></p>
        : text.numara && <p className={styles.ceas}>{text.numara.text} <Numaratoare pana={text.numara.pana} /></p>}
      {buton && <Button compact className={styles.buton} href={buton.href}>{buton.text} <ArrowRightIcon weight="bold" aria-hidden="true" /></Button>}
    </div>
  </section>;
}
