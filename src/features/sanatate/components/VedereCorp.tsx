import { useState } from 'react';
import { Button } from '../../../shared/ui/Button';
import { ultimaCu, ZILNICE, type Zilnica } from '../lib/performanta';
import { ziData, ziNume } from '../lib/text';
import { AZI, axa, bandaIncarcarii, fataDeBanda, valori, type Zi } from '../lib/zile';
import { Coloane } from './Coloane';
import { FataDeTine } from './FataDeTine';
import { Grafic } from './Grafic';
import { Pastile } from './Pastile';
import { Tabel } from './Tabel';
import suprafete from './Suprafete.module.css';
import styles from './Performanta.module.css';

type Props = { zile: Zi[]; ales: number; alege: (i: number) => void };
const INCARCARE = { '-1': 'sub intervalul tău', 0: 'în intervalul tău', 1: 'peste intervalul tău' };
const CAT = 30;

/** Încărcarea pe 7 zile, peste banda în care omul stă de obicei. */
function Incarcarea({ zile, ales, alege }: Props) {
  // Azi ceasul poate să nu fi trimis încă valoarea: rămâne ultima cunoscută.
  const i = ales === AZI ? ultimaCu(zile, 'load7')?.i ?? AZI : ales;
  const { cifre } = zile[i], banda = bandaIncarcarii(cifre), fata = fataDeBanda(cifre), benzi = zile.map((z) => bandaIncarcarii(z.cifre));
  const sir = zile.map((z) => z.cifre.load7 ?? null), v = cifre.load7;
  return <section className={suprafete.panou}><h2 className={suprafete.titlu}>Încărcarea ta</h2>
    <p className={suprafete.sub}>Cât ai muncit în ultimele 7 zile, după ceas. Banda e între 0,8 și 1,3 din media ultimelor șase săptămâni: sub ea forma scade încet, iar mult peste ea se adună oboseala.</p>
    <div className={styles.principal} aria-live="polite"><strong>{v ?? 'Fără date'}</strong><span>{ziData(zile[i])}{fata !== null && banda && `, ${INCARCARE[fata]}, ${banda[0]}–${banda[1]}`}</span></div>
    <Grafic axa={axa([0, ...valori(sir), ...benzi.flatMap((b) => b ?? [])], 20)} linii={[{ valori: sir, lime: true }]} benzi={benzi} treapta={String} ales={i} muta={alege}
      eticheta="Alege ziua din graficul încărcării" citit={`${ziData(zile[i])}, ${v === undefined ? 'fără date' : `încărcare ${v}`}`} etichete={[0, 30, 60, AZI].map((k) => ziData(zile[k]))} />
    <div className={styles.jos}><span className={suprafete.legenda}><span><i style={{ background: 'var(--color-border)', height: 11 }} />intervalul tău obișnuit</span></span></div>
  </section>;
}

/** Caloriile, pașii, recuperarea și stresul, zi cu zi, față de media lunii. */
function ZiCuZi({ zile, ales, alege }: Props) {
  const oferite = (Object.keys(ZILNICE) as Zilnica[]).filter((c) => ultimaCu(zile, c));
  const [aleasa, setAleasa] = useState<Zilnica>('kcal');
  const [tabel, setTabel] = useState(false);
  if (!oferite.length) return null;
  const cheie = oferite.includes(aleasa) ? aleasa : oferite[0], M = ZILNICE[cheie];
  // Fereastra de 30 de zile se termină azi, sau la ziua aleasă când aceasta e mai veche.
  const sfarsit = ales > AZI - CAT ? AZI : Math.max(CAT - 1, ales), start = sfarsit - CAT + 1, vazute = zile.slice(start, sfarsit + 1);
  const sir = vazute.map((z) => z.cifre[cheie] ?? null), pline = valori(M.cumulativ && sfarsit === AZI ? sir.slice(0, -1) : sir);
  const media = pline.length ? Math.round(pline.reduce((a, b) => a + b, 0) / pline.length) : null;
  const v = zile[ales].cifre[cheie], arata = (x: number | null | undefined) => x == null ? 'fără date' : M.arata(x);
  return <section className={suprafete.panou}>
    <div className={styles.cap}><h2 className={suprafete.titlu}>Zi cu zi</h2><Pastile eticheta="Ce arată zilele" lista={oferite.map((c) => [c, ZILNICE[c].nume])} aleasa={cheie} alege={setAleasa} /></div>
    <div className={styles.principal} aria-live="polite"><strong>{arata(v)}</strong><span>{ziNume(zile[ales])}, {ziData(zile[ales])}{ales === AZI && M.cumulativ && ', până acum'}.{media !== null && ` Media zilelor din grafic: ${arata(media)}.`}</span></div>
    {tabel ? <Tabel nume={M.nume} randuri={[...vazute].reverse().map((z) => ({ cheie: z.iso, celule: [`${ziNume(z)}, ${ziData(z)}`, arata(z.cifre[cheie])] }))} />
      : <Coloane coloane={sir.map((x) => [x ?? 0])} culori={['var(--color-accent)']} scala={axa([0, ...valori(sir)], M.pas)} treapta={M.treapta} reper={media} ales={ales - start} muta={(k) => alege(start + k)}
        eticheta="Alege ziua din coloane" citit={`${ziData(zile[ales])}, ${arata(v)}`} etichete={[0, 10, 20, CAT - 1].map((k) => ziData(vazute[k]))} />}
    <div className={styles.jos}><span className={suprafete.legenda}>{!tabel && media !== null && <span><i style={{ height: 0, borderTop: '2px dashed currentColor', background: 'none' }} />media</span>}</span>
      <Button variant="link" onClick={() => setTabel(!tabel)}>{tabel ? 'Arată graficul' : 'Arată ca tabel'}</Button></div>
  </section>;
}

export const VedereCorp = (props: Props) => <>
  {ultimaCu(props.zile, 'load7') && <Incarcarea {...props} />}
  <ZiCuZi {...props} />
  <FataDeTine {...props} />
</>;
