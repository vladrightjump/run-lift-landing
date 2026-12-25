import { useMemo, useState } from 'react';
import type { FormaCeas } from '../data/api';
import { Button } from '../../../shared/ui/Button';
import { alergarile, CURSE, mediaDinainte, MASURI, saptamanile, schimbarea, ultimaCu } from '../lib/performanta';
import { durata, km, ritm, ziData, ziNume } from '../lib/text';
import { axa, type Antrenament, type Zi } from '../lib/zile';
import { Cifre, type Cifra } from './Cifre';
import { Grafic } from './Grafic';
import { Saptamani } from './Saptamani';
import suprafete from './Suprafete.module.css';
import styles from './Performanta.module.css';

const zecimal = (v: number) => String(Math.round(v * 10) / 10).replace('.', ',');

function Ritmuri({ zile, deschide }: { zile: Zi[]; deschide: (a: Antrenament) => void }) {
  const ture = useMemo(() => alergarile(zile), [zile]);
  const [ales, setAles] = useState(ture.length - 1);
  const i = Math.min(ales, ture.length - 1), a = ture[i];
  if (ture.length < 2) return <section className={suprafete.panou}><h2 className={suprafete.titlu}>Ritmul alergărilor</h2><p className={suprafete.sub}>Apare după două alergări de cel puțin un kilometru.</p></section>;
  // Ritmul mai mic e mai rapid, deci axa e întoarsă: mai sus înseamnă mai repede.
  const prag = ture.map((t) => { const p = ultimaCu(zile, 'pace', t.i)?.cifre.pace; return p ? -p : null; });
  const ritmuri = ture.map((t) => -t.ritm);
  const spune = `${ritm(a.ritm)} pe ${km(a.km)}`;
  return <section className={suprafete.panou}><h2 className={suprafete.titlu}>Ritmul alergărilor</h2>
    <p className={suprafete.sub}>Un punct e o alergare. Mai sus înseamnă mai repede.</p>
    <div className={styles.principal} aria-live="polite"><strong>{ritm(a.ritm)}</strong><span>{ziNume(zile[a.i])}, {ziData(zile[a.i])}: {km(a.km)}{a.bpm && `, puls mediu ${a.bpm}`}</span></div>
    <Grafic axa={axa([...ritmuri, ...prag.filter((p) => p !== null)], 15)} linii={[{ valori: prag }, { valori: ritmuri, lime: true, puncte: true }]} treapta={(v) => durata(-v)} ales={i} muta={setAles}
      eticheta="Alege alergarea" citit={`${ziData(zile[a.i])}, ${spune}`} etichete={[ziData(zile[ture[0].i]), ziData(zile[ture[ture.length - 1].i])]} />
    <div className={styles.jos}><span className={suprafete.legenda}>{prag.some((p) => p !== null) && <span><i style={{ background: 'var(--sn-alta)', height: 2 }} />ritmul de prag</span>}</span>
      <Button variant="link" onClick={() => deschide(a)}>Deschide alergarea</Button></div>
  </section>;
}

/** Forma la alergare: pragul, VO2 max, timpii estimați, ritmul fiecărei alergări și kilometrii pe săptămână. */
export function VedereAlergare({ zile, forma, deschide }: { zile: Zi[]; forma: FormaCeas | null; deschide: (a: Antrenament) => void }) {
  const sapt = useMemo(() => saptamanile(zile), [zile]);
  const [aleasa, setAleasa] = useState(sapt.length - 1);
  const media = mediaDinainte(sapt, sapt.length - 1, MASURI.km);
  const valoare = (nume: string, cheie: Parameters<typeof schimbarea>[1], arata: (v: number) => string): Cifra[] => {
    const s = schimbarea(zile, cheie);
    return s ? [{ nume, valoare: arata(s.acum), nota: s.atunci === null ? undefined : s.atunci === s.acum ? 'la fel ca acum patru săptămâni' : `acum patru săptămâni ${arata(s.atunci)}` }] : [];
  };
  const cifre = [
    ...valoare('Ritm de prag', 'pace', ritm), ...valoare('Puls de prag', 'threshold', (v) => `${v} bpm`), ...valoare('VO2 max', 'vo2max', zecimal), ...valoare('Nivel de alergare', 'level', zecimal),
    ...(media ? [{ nume: 'Km pe săptămână', valoare: km(media), nota: 'media ultimelor patru săptămâni întregi' }] : []),
  ];
  const curse = CURSE.flatMap(({ cheie, nume, km: lungime }) => { const t = forma?.[cheie]; return t ? [{ nume, valoare: durata(t), nota: ritm(t / lungime) }] : []; });
  return <>
    <section className={suprafete.panou}><h2 className={suprafete.titlu}>Forma ta</h2>
      <p className={suprafete.sub}>{cifre.length ? 'Pragul e ritmul pe care l-ai putea ține cam o oră. Valorile le calculează ceasul din alergările tale.' : 'Apare după câteva alergări cu ceasul la mână. Ceasul calculează pragul și VO2 max din ele.'}</p>
      {cifre.length > 0 && <Cifre cifre={cifre} />}</section>
    {curse.length > 0 && <section className={suprafete.panou}><h2 className={suprafete.titlu}>Cât ai scoate azi</h2>
      <p className={suprafete.sub}>Timpii estimați de ceas după forma ta de acum, pe teren plat.</p><Cifre cifre={curse} /></section>}
    <Ritmuri zile={zile} deschide={deschide} />
    <Saptamani zile={zile} sapt={sapt} aleasa={aleasa} alege={setAleasa} masuri={['km']} titlu="Kilometri pe săptămână" />
  </>;
}
