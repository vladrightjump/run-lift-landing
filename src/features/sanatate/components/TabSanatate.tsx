import { useMemo, useState, type CSSProperties } from 'react';
import { oraLaChisinau } from '../../../shared/lib/formatare';
import type { Training } from '../../../shared/lib/member';
import { Button } from '../../../shared/ui/Button';
import { Dialog } from '../../../shared/ui/Dialog';
import { Tabs } from '../../../shared/ui/Tabs';
import type { DateCeas } from '../data/api';
import type { Sanatate } from '../data/useSanatate';
import { MARCI } from '../lib/marci';
import { AZI, fataDeObicei, reperele, ZILE_CEAS, zilele, type Antrenament } from '../lib/zile';
import { ceas } from '../lib/text';
import { Acord, Conectare } from './Conectare';
import { Fisa } from './Fisa';
import { VedereAlergare } from './VedereAlergare';
import { VedereAntrenament } from './VedereAntrenament';
import { VedereAzi } from './VedereAzi';
import { VedereCorp } from './VedereCorp';
import sticla from './Sticla.module.css';
import styles from './TabSanatate.module.css';

const PROBLEME = {
  refuzat: 'Nu ai dat acordul la marca ceasului, deci nu am legat nimic.',
  conectare: 'Conectarea nu a reușit. Încearcă din nou.',
  citire: 'Nu am putut citi datele ceasului. Ce aveam deja a rămas aici.',
  acord: 'Acordul nu s-a salvat. Încearcă din nou.',
  deconectare: 'Ceasul nu a fost deconectat. Încearcă din nou.',
};

const VEDERI = [{ id: 'azi', content: 'Ziua' }, { id: 'antrenament', content: 'Antrenament' }, { id: 'alergare', content: 'Alergare' }, { id: 'corp', content: 'Corp' }] as const;
type Vedere = (typeof VEDERI)[number]['id'];
const tabId = (v: Vedere) => `sanatate-${v}`, panelId = (v: Vedere) => `vedere-${v}`;

/** Lumina de sub sticlă. Crește când valorile zilei arată odihnă. */
const Lumina = ({ tonus = 0 }: { tonus?: number }) =>
  <div aria-hidden="true" className={styles.lumina} style={{ '--putere': 0.75 + tonus * 0.08 } as CSSProperties}><span /><span /></div>;

function Panou({ sursa, date, acum, azi, urmatoarele, reconecteaza }: {
  sursa: Sanatate; date: DateCeas; acum: number; azi: string; urmatoarele: Training[]; reconecteaza: () => void;
}) {
  const zile = useMemo(() => zilele(date, azi), [date, azi]);
  const repere = useMemo(() => reperele(date), [date]);
  const [vedere, setVedere] = useState<Vedere>('azi');
  const [fisa, setFisa] = useState<Antrenament>();
  const [ales, setAles] = useState(AZI);
  const [intreaba, setIntreaba] = useState(false);
  const ora = oraLaChisinau(acum), { link } = date, marca = link && MARCI[link.provider].nume;
  const tonus = (fataDeObicei(zile, 'somn', ales) ?? 0) - (fataDeObicei(zile, 'puls', ales) ?? 0) + (fataDeObicei(zile, 'hrv', ales) ?? 0);
  return <>
    <Lumina tonus={tonus} />
    {link?.lost ? <div className={`${sticla.sticla} ${styles.veste}`}><p>{marca} a închis accesul, deci zilele noi nu mai vin.</p><Button compact size="small" onClick={reconecteaza}>Conectează din nou</Button></div>
      : link && !link.agreed ? <div className={styles.acordNou}><p>Acum putem arăta și caloriile, stresul, pașii, încărcarea, recuperarea, forma și turele. Ca să le aducem, avem nevoie din nou de acordul tău. Până atunci rămâne ce ai deja, fără zile noi.</p>
        <Acord marca={link.provider} titlu="Acordul tău s-a schimbat" buton="Sunt de acord, adu datele" ocupat={sursa.lucreaza === 'acord'} trimite={() => void sursa.accepta()} /></div>
      : link?.provider === 'garmin' && !link.synced_at ? <div className={`${sticla.sticla} ${styles.veste}`} role="status"><p>Garmin e conectat. Zilele apar aici după ce se sincronizează ceasul; cele de dinainte de conectare nu vin.</p></div>
      // Ultimele patru zile se recitesc la fiecare deschidere; doar prima aducere merită anunțată.
      : link && link.left > 4 && sursa.problema !== 'citire' && <div className={`${sticla.sticla} ${styles.veste}`} role="status"><p>{marca} e conectat. Aducem zilele: {ZILE_CEAS - link.left} din {ZILE_CEAS}.</p>
        <div aria-hidden="true" className={styles.progres}><span className={sticla.curge} style={{ width: `${(1 - link.left / ZILE_CEAS) * 100}%` }} /></div></div>}
    <div className={styles.vederi}><Tabs variant="line" label="Ce vezi din datele ceasului" tabs={VEDERI} selected={vedere} onSelect={setVedere} tabId={tabId} panelId={panelId} /></div>
    {VEDERI.map(({ id }) => <div key={id} role="tabpanel" id={panelId(id)} aria-labelledby={tabId(id)} hidden={id !== vedere} className={styles.vedere}>{id === vedere && {
      azi: <VedereAzi zile={zile} ales={ales} alege={setAles} urmatoarele={urmatoarele} ora={ora} repere={repere} deschide={setFisa} />,
      antrenament: <VedereAntrenament zile={zile} repere={repere} deschide={setFisa} />,
      alergare: <VedereAlergare zile={zile} forma={link?.fitness ?? null} deschide={setFisa} />,
      corp: <VedereCorp zile={zile} ales={ales} alege={setAles} />,
    }[id]}</div>)}
    <section className={styles.final}>
      <div><h2 className={sticla.titlu}>Doar tu vezi asta</h2>
        <p>Organizatorii și ceilalți membri nu au acces la datele tale. Comparăm valorile doar cu ale tale din cele 28 de zile dinainte. Nu e un sfat medical.</p>
        {link?.synced_at && <p>{marca}, citit ultima dată la {ceas(oraLaChisinau(Date.parse(link.synced_at)))}.</p>}</div>
      <div className={styles.actiuni}>
        {date.brands.length > 1 && <Button compact variant="secondary" size="small" onClick={reconecteaza}>Schimbă ceasul</Button>}
        <Button compact variant="secondary" size="small" onClick={() => setIntreaba(true)}>Deconectează ceasul</Button></div>
    </section>
    {fisa && <Fisa a={fisa} zi={zile[fisa.i]} repere={repere} inchide={() => setFisa(undefined)} />}
    {intreaba && <Dialog titlu="Deconectezi ceasul?" rol="alertdialog" clasa={styles.dialog} onInchide={() => setIntreaba(false)}>
      <div className={styles.intrebare}><p>Ștergem toate datele aduse de la ceas și păstrate aici. În aplicația ceasului rămân neatinse.</p>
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
    {lucreaza === 'conectare' && !reconecteaza && window.location.hash === '#sanatate' && <p role="status">Se leagă ceasul…</p>}
    {!date.link || reconecteaza ? <><Lumina /><Conectare sursa={sursa} date={date} renunta={reconecteaza ? () => setReconecteaza(false) : undefined} /></>
      : <Panou sursa={sursa} date={date} acum={acum} azi={azi} urmatoarele={urmatoarele} reconecteaza={() => setReconecteaza(true)} />}
  </div>;
}
