import { useMemo, useState, type CSSProperties } from 'react';
import { oraLaChisinau } from '../../../shared/lib/formatare';
import type { Training } from '../../../shared/lib/member';
import { Button } from '../../../shared/ui/Button';
import { Dialog } from '../../../shared/ui/Dialog';
import type { DateCeas } from '../data/api';
import type { Sanatate } from '../data/useSanatate';
import { AZI, fataDeObicei, pulsMaxim, ZILE_CEAS, zilele } from '../lib/zile';
import { ceas } from '../lib/text';
import { AtunciSiAcum } from './AtunciSiAcum';
import { Cadran } from './Cadran';
import { CatDeGreu } from './CatDeGreu';
import { CeAiFacut } from './CeAiFacut';
import { Conectare } from './Conectare';
import { FataDeTine } from './FataDeTine';
import { Saptamana } from './Saptamana';
import { Ziua } from './Ziua';
import sticla from './Sticla.module.css';
import styles from './TabSanatate.module.css';

const PROBLEME = {
  refuzat: 'Nu ai dat acordul la COROS, deci nu am legat nimic.',
  conectare: 'Conectarea nu a reușit. Încearcă din nou.',
  citire: 'COROS nu a răspuns. Ce aveam deja a rămas aici.',
  deconectare: 'Ceasul nu a fost deconectat. Încearcă din nou.',
};

/** Lumina de sub sticlă. Crește când valorile zilei arată odihnă. */
const Lumina = ({ tonus = 0 }: { tonus?: number }) =>
  <div aria-hidden="true" className={styles.lumina} style={{ '--putere': 0.75 + tonus * 0.08 } as CSSProperties}><span /><span /></div>;

function Panou({ sursa, date, acum, azi, urmatoarele, reconecteaza }: {
  sursa: Sanatate; date: DateCeas; acum: number; azi: string; urmatoarele: Training[]; reconecteaza: () => void;
}) {
  const zile = useMemo(() => zilele(date, azi), [date, azi]);
  const maxim = useMemo(() => pulsMaxim(date.workouts), [date]);
  const [ales, setAles] = useState(AZI);
  const [intreaba, setIntreaba] = useState(false);
  const ora = oraLaChisinau(acum), { link } = date;
  const tonus = (fataDeObicei(zile, 'somn', ales) ?? 0) - (fataDeObicei(zile, 'puls', ales) ?? 0) + (fataDeObicei(zile, 'hrv', ales) ?? 0);
  return <>
    <Lumina tonus={tonus} />
    {link?.lost ? <div className={`${sticla.sticla} ${styles.veste}`}><p>COROS a închis accesul, deci zilele noi nu mai vin.</p><Button compact size="small" onClick={reconecteaza}>Conectează din nou</Button></div>
      // Ultimele patru zile se recitesc la fiecare deschidere; doar prima aducere merită anunțată.
      : link && link.left > 4 && sursa.problema !== 'citire' && <div className={`${sticla.sticla} ${styles.veste}`} role="status"><p>COROS e conectat. Aducem zilele: {ZILE_CEAS - link.left} din {ZILE_CEAS}.</p>
        <div aria-hidden="true" className={styles.progres}><span className={sticla.curge} style={{ width: `${(1 - link.left / ZILE_CEAS) * 100}%` }} /></div></div>}
    <Saptamana zile={zile} ales={ales} alege={setAles} />
    <section className={styles.erou} aria-label="Ziua aleasă">
      <Cadran zi={zile[ales]} acum={ales === AZI ? ora : null} />
      <Ziua zile={zile} ales={ales} urmatoarele={urmatoarele} ora={ora} alege={setAles} />
    </section>
    <FataDeTine zile={zile} ales={ales} alege={setAles} />
    <div className={styles.doua}><CeAiFacut zile={zile} ales={ales} alege={setAles} /><CatDeGreu zile={zile} ales={ales} maxim={maxim} /></div>
    <AtunciSiAcum zile={zile} />
    <section className={styles.final}>
      <div><h2 className={sticla.titlu}>Doar tu vezi asta</h2>
        <p>Organizatorii și ceilalți membri nu au acces la datele tale. Comparăm valorile doar cu ale tale din cele 28 de zile dinainte. Nu e un sfat medical.</p>
        {link?.synced_at && <p>COROS, citit ultima dată la {ceas(oraLaChisinau(Date.parse(link.synced_at)))}.</p>}</div>
      <Button compact variant="secondary" size="small" onClick={() => setIntreaba(true)}>Deconectează ceasul</Button>
    </section>
    {intreaba && <Dialog titlu="Deconectezi ceasul?" rol="alertdialog" clasa={styles.dialog} onInchide={() => setIntreaba(false)}>
      <div className={styles.intrebare}><p>Ștergem somnul, pulsul și antrenamentele păstrate aici. În aplicația ceasului rămân neatinse.</p>
        <div className={styles.actiuni}>
          <Button compact variant="danger-outline" size="small" disabled={sursa.lucreaza === 'deconectare'} onClick={() => void sursa.deconecteaza().then(() => setIntreaba(false))}>Deconectează și șterge</Button>
          <Button compact variant="secondary" size="small" onClick={() => setIntreaba(false)}>Păstrează</Button></div></div>
    </Dialog>}
  </>;
}

export function TabSanatate({ sursa, acum, azi, urmatoarele }: { sursa: Sanatate; acum: number; azi: string; urmatoarele: Training[] }) {
  const [reconecteaza, setReconecteaza] = useState(false);
  const { date, problema, lucreaza } = sursa;
  if (!date) return null;
  return <div className={styles.radacina} data-css="sanatate">
    {problema && <div className={`${sticla.sticla} ${styles.veste}`} role="alert"><p>{PROBLEME[problema]}</p>
      {problema === 'citire' && <Button compact variant="secondary" size="small" onClick={sursa.reincearca}>Încearcă din nou</Button>}</div>}
    {lucreaza === 'conectare' && !date.link && window.location.hash === '#sanatate' && <p role="status">Se leagă ceasul…</p>}
    {!date.link || reconecteaza ? <><Lumina /><Conectare sursa={sursa} renunta={reconecteaza ? () => setReconecteaza(false) : undefined} /></>
      : <Panou sursa={sursa} date={date} acum={acum} azi={azi} urmatoarele={urmatoarele} reconecteaza={() => setReconecteaza(true)} />}
  </div>;
}
