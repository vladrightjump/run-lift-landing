import { useMemo, useState } from 'react';
import { Button } from '../../../shared/ui/Button';
import { MASURI, mediaDinainte, suma, type Sapt } from '../lib/performanta';
import { ziData } from '../lib/text';
import { axa, type Zi } from '../lib/zile';
import { TREPTE } from './Bare';
import { Coloane } from './Coloane';
import { Pastile } from './Pastile';
import { Tabel } from './Tabel';
import suprafete from './Suprafete.module.css';
import styles from './Performanta.module.css';

type Cheie = keyof typeof MASURI;
const intreg = (v: number | null) => v === null ? null : Math.round(v * 10) / 10;

/** Săptămână de săptămână: cât ai lucrat, față de media celor patru dinainte. Timpul se împarte după efort. */
export function Saptamani({ zile, sapt, aleasa, alege, masuri, titlu }: {
  zile: Zi[]; sapt: Sapt[]; aleasa: number; alege: (k: number) => void; masuri: Cheie[]; titlu: string;
}) {
  const [cheie, setCheie] = useState(masuri[0]);
  const [tabel, setTabel] = useState(false);
  // O măsură pe care ceasul n-a trimis-o niciodată nu se oferă.
  const oferite = useMemo(() => masuri.filter((c) => sapt.some((s) => (suma(s.antr, MASURI[c]) ?? 0) > 0)), [masuri, sapt]);
  const masura = MASURI[oferite.includes(cheie) ? cheie : oferite[0] ?? 'timp'];
  const totaluri = sapt.map((s) => suma(s.antr, masura)), media = mediaDinainte(sapt, aleasa, masura);
  const arata = (v: number | null) => v === null ? 'fără date' : masura.arata(intreg(v)!);
  const nume = (s: Sapt) => `${ziData(s.zile[0])} – ${ziData(zile[s.luni + 6] ?? zile[zile.length - 1])}`;
  const eAcum = aleasa === sapt.length - 1, peEfort = masura === MASURI.timp && sapt.some((s) => s.antr.some((a) => a.efort));
  if (!oferite.length) return <section className={suprafete.panou}><h2 className={suprafete.titlu}>{titlu}</h2><p className={suprafete.sub}>Apare după primul antrenament făcut cu ceasul la mână.</p></section>;
  return <section className={suprafete.panou}>
    <div className={styles.cap}><h2 className={suprafete.titlu}>{titlu}</h2>
      {oferite.length > 1 && <Pastile eticheta="Ce arată săptămânile" lista={oferite.map((c) => [c, MASURI[c].nume])} aleasa={oferite.includes(cheie) ? cheie : oferite[0]} alege={setCheie} />}</div>
    <div className={styles.principal} aria-live="polite"><strong>{arata(totaluri[aleasa])}</strong>
      <span>{nume(sapt[aleasa])}{eAcum && ', până acum'}.{media !== null && ` Media celor patru săptămâni dinainte: ${arata(media)}.`}</span></div>
    {tabel ? <Tabel nume={titlu} cap={['Săptămâna', ...oferite.map((c) => MASURI[c].nume)]} randuri={[...sapt].reverse().map((s) => ({
      cheie: s.zile[0].iso, celule: [nume(s), ...oferite.map((c) => { const v = suma(s.antr, MASURI[c]); return v === null ? '–' : MASURI[c].arata(intreg(v)!); })],
    }))} />
      : <Coloane coloane={sapt.map((s, k) => peEfort
        ? TREPTE.map((_, t) => s.zile.reduce((m, z) => m + z.efort[t], 0)) : [totaluri[k] ?? 0])} culori={peEfort ? TREPTE.map((t) => t.culoare) : ['var(--color-accent)']}
      scala={axa([0, ...totaluri.map((v) => v ?? 0), media ?? 0], masura.pas)} treapta={masura.treapta} reper={media} ales={aleasa} muta={alege}
      eticheta="Alege săptămâna" citit={`${nume(sapt[aleasa])}, ${arata(totaluri[aleasa])}`} etichete={[0, 4, 8, 11].map((k) => ziData(sapt[k].zile[0]))} />}
    <div className={styles.jos}>
      <span className={suprafete.legenda}>{!tabel && peEfort && TREPTE.map((t) => <span key={t.nume}><i style={{ background: t.culoare }} />{t.nume.toLowerCase()}</span>)}
        {!tabel && media !== null && <span><i style={{ height: 0, borderTop: '2px dashed currentColor', background: 'none' }} />media de dinainte</span>}</span>
      <Button variant="link" onClick={() => setTabel(!tabel)}>{tabel ? 'Arată graficul' : 'Arată ca tabel'}</Button></div>
  </section>;
}
