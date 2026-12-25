import { useState } from 'react';
import { Button } from '../../../shared/ui/Button';
import { FELURI, trece, type Filtru } from '../lib/performanta';
import { ceas, durata, km, mii, ritm, ziData, ziNume } from '../lib/text';
import type { Antrenament, Zi } from '../lib/zile';
import { Pastile } from './Pastile';
import suprafete from './Suprafete.module.css';
import styles from './Performanta.module.css';

type Deschide = (a: Antrenament) => void;
const PRIMELE = 10;

/** Rânduri cu durata, distanța, ritmul, pulsul, caloriile și încărcarea. Un rând deschide antrenamentul. */
export const Lista = ({ antr, zile, deschide }: { antr: Antrenament[]; zile: Zi[]; deschide: Deschide }) =>
  <ul className={styles.lista}>{antr.map((a) => <li key={a.id}><button type="button" className={styles.rand} aria-haspopup="dialog" onClick={() => deschide(a)}>
    <b data-grup={a.grup}>{a.nume}<small>{ziNume(zile[a.i])}, {ziData(zile[a.i])}, {ceas(a.start / 60)}</small></b>
    <span>{durata(a.secunde)}</span>
    <span>{a.km && km(a.km)}</span>
    <span>{a.km && a.fel === 'alergare' && ritm(a.secunde / a.km)}</span>
    <span>{a.bpm && `${a.bpm} bpm`}</span>
    <span>{a.fisa.kcal !== undefined && `${mii(a.fisa.kcal)} kcal`}</span>
    <span>{a.fisa.load !== undefined && `încărcare ${a.fisa.load}`}</span>
  </button></li>)}</ul>;

/** Toate antrenamentele din cele 90 de zile, de la cel mai nou. */
export function Antrenamente({ zile, deschide }: { zile: Zi[]; deschide: Deschide }) {
  const [filtru, setFiltru] = useState<Filtru>('toate');
  const [toate, setToate] = useState(false);
  const antr = zile.flatMap((z) => z.antr).reverse();
  const filtre = ([['toate', 'Toate'], ['grup', 'Run + Lift'], ...Object.entries(FELURI)] as [Filtru, string][]).filter(([f]) => antr.some((a) => trece(a, f)));
  const vazute = antr.filter((a) => trece(a, filtru));
  if (!antr.length) return null;
  return <section className={suprafete.panou}><h2 className={suprafete.titlu}>Toate antrenamentele</h2>
    <p className={suprafete.sub}>Apasă pe unul ca să vezi pulsul minut cu minut, zonele și turele.</p>
    {filtre.length > 2 && <Pastile eticheta="Ce antrenamente vezi" lista={filtre} aleasa={filtru} alege={(f) => { setFiltru(f); setToate(false); }} />}
    <Lista antr={toate ? vazute : vazute.slice(0, PRIMELE)} zile={zile} deschide={deschide} />
    {vazute.length > PRIMELE && !toate && <div className={styles.jos}><Button variant="link" onClick={() => setToate(true)}>Arată toate cele {vazute.length}</Button></div>}
  </section>;
}
