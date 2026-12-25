import type { Training } from '../../../shared/lib/member';
import { ZILNICE, type Zilnica } from '../lib/performanta';
import { numeRecuperare, numeStres, ziData } from '../lib/text';
import { AZI, bandaIncarcarii, intervalul, type Antrenament, type Repere, type Zi } from '../lib/zile';
import { Lista } from './Antrenamente';
import { Cadran } from './Cadran';
import { CatDeGreu } from './CatDeGreu';
import { CeAiFacut } from './CeAiFacut';
import { Cifre, type Cifra } from './Cifre';
import { Saptamana } from './Saptamana';
import { Ziua } from './Ziua';
import suprafete from './Suprafete.module.css';
import styles from './TabSanatate.module.css';

/** Ziua în cifre: fiecare valoare cu ce e obișnuit pentru omul acesta. */
function cifreleZilei(zile: Zi[], ales: number): Cifra[] {
  const { cifre } = zile[ales], banda = bandaIncarcarii(cifre);
  const zilnica = (cheie: Zilnica, nume = ''): Cifra[] => {
    const v = cifre[cheie], M = ZILNICE[cheie];
    if (v === undefined) return [];
    const b = intervalul(zile, (z) => z.cifre[cheie] ?? null, ales);
    return [{ nume: M.nume, valoare: M.arata(v), nota: [nume, ales === AZI && M.cumulativ && 'până acum', b && `de obicei ${M.treapta(b[0])}–${M.treapta(b[1])}`].filter(Boolean).join(', ') }];
  };
  return [
    ...zilnica('kcal'), ...zilnica('steps'),
    ...(cifre.load7 === undefined ? [] : [{ nume: 'Încărcare, 7 zile', valoare: String(cifre.load7), nota: banda ? `obișnuit ${banda[0]}–${banda[1]}` : undefined }]),
    ...zilnica('recovery', cifre.recovery === undefined ? '' : numeRecuperare(cifre.recovery)),
    ...zilnica('stress', cifre.stress === undefined ? '' : numeStres(cifre.stress)),
    ...(cifre.low && cifre.high ? [{ nume: 'Puls, minim și maxim', valoare: `${cifre.low}–${cifre.high}`, nota: 'bpm, în toată ziua' }] : []),
  ];
}

export function VedereAzi({ zile, ales, alege, urmatoarele, ora, repere, deschide }: {
  zile: Zi[]; ales: number; alege: (i: number) => void; urmatoarele: Training[]; ora: number; repere: Repere | null; deschide: (a: Antrenament) => void;
}) {
  const zi = zile[ales], cifre = cifreleZilei(zile, ales), trimite = zile.some((z) => Object.keys(z.cifre).length > 0);
  return <>
    <Saptamana zile={zile} ales={ales} alege={alege} />
    <section className={styles.erou} aria-label="Ziua aleasă">
      <Cadran zi={zi} acum={ales === AZI ? ora : null} />
      <Ziua zile={zile} ales={ales} urmatoarele={urmatoarele} ora={ora} usor={repere?.usor} alege={alege} />
    </section>
    {(trimite || zi.antr.length > 0) && <section className={suprafete.panou}><h2 className={suprafete.titlu}>Ziua în cifre</h2>
      <p className={suprafete.sub}>{ziData(zi)}. Caloriile active sunt cele arse prin mișcare, peste ce consumă corpul în repaus.</p>
      {cifre.length > 0 ? <Cifre cifre={cifre} /> : <p>Ceasul nu a trimis încă valorile acestei zile.</p>}
      {zi.antr.length > 0 && <Lista antr={zi.antr} zile={zile} deschide={deschide} />}</section>}
    <div className={styles.doua}><CeAiFacut zile={zile} ales={ales} alege={alege} /><CatDeGreu zile={zile} ales={ales} repere={repere} /></div>
  </>;
}
