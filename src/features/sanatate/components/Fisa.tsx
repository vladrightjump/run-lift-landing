import { useState } from 'react';
import type { Tura } from '../data/api';
import { Button } from '../../../shared/ui/Button';
import { Dialog } from '../../../shared/ui/Dialog';
import { ceas, durata, km, mii, ritm, ziData, ziNume } from '../lib/text';
import { axa, valori, type Antrenament, type Repere, type Zi } from '../lib/zile';
import { Cifre, type Cifra } from './Cifre';
import { Grafic } from './Grafic';
import { Tabel } from './Tabel';
import { Zone } from './Zone';
import suprafete from './Suprafete.module.css';
import tab from './TabSanatate.module.css';
import styles from './Fisa.module.css';

const ACCENT: Record<string, string> = { Recovery: 'refacere', Base: 'bază', Tempo: 'tempo', Threshold: 'prag', 'VO2 Max': 'VO2 max', VO2max: 'VO2 max', Anaerobic: 'anaerob', Sprint: 'sprint' };
const numeTura = ({ name, rest }: Tura, k: number) => rest ? 'Pauză'
  : (name ?? `Tura ${k + 1}`).replace(/^Run\b/, 'Alergare').replace(/^Functional Workout\b/, 'Exerciții').replace(/^Rest\b/, 'Pauză');
const zecimal = (v: number) => v.toFixed(1).replace('.', ',');
/** Sub 100 de metri, ritmul unei ture ar fi zgomot. */
const ritmTura = ({ meters, seconds, rest }: Tura) => !rest && meters && seconds && meters >= 100 ? ritm(seconds / meters * 1000) : '–';

function cifre({ secunde, km: distanta, fel, bpm, inima, fisa: f }: Antrenament): Cifra[] {
  const puls = valori(inima), alearga = fel === 'alergare';
  const pune = (nume: string, v: number | null | undefined, arata: (v: number) => string, nota?: string): Cifra[] => v == null ? [] : [{ nume, valoare: arata(v), nota }];
  return [
    { nume: 'Timp', valoare: durata(secunde), nota: f.total && f.total - secunde >= 60 ? `${durata(f.total)} cu pauze` : undefined },
    ...pune('Distanță', distanta, km),
    ...pune('Ritm mediu', alearga && distanta ? secunde / distanta : null, ritm, f.adjusted ? `${ritm(f.adjusted)} pe teren plat` : undefined),
    ...pune('Cel mai bun km', f.best, ritm),
    ...pune('Puls mediu', bpm, (v) => `${v} bpm`, puls.length ? `maxim ${Math.max(...puls)}` : undefined),
    ...pune('Calorii', f.kcal, (v) => `${mii(v)} kcal`),
    ...pune('Încărcare', f.load, mii, f.focus && `accent pe ${ACCENT[f.focus] ?? f.focus}`),
    ...pune('Efect aerob', f.aerobic, zecimal, 'din 5'),
    ...pune('Efect anaerob', f.anaerobic, zecimal, 'din 5'),
    ...pune('Putere', f.power, (v) => `${v} W`),
    ...pune('Cadență', f.cadence, (v) => String(v), `pași pe minut${f.stride ? `, câte ${f.stride} cm` : ''}`),
    ...pune('Urcare', f.up, (v) => `${v} m`, f.down === undefined ? undefined : `coborâre ${f.down} m`),
  ];
}

/** Un antrenament cu tot ce a măsurat ceasul: valori, puls pe minute, zone, ture. */
export function Fisa({ a, zi, repere, inchide }: { a: Antrenament; zi: Zi; repere: Repere | null; inchide: () => void }) {
  const inima = a.inima && valori(a.inima).length > 1 ? a.inima : null;
  const [minut, setMinut] = useState(() => Math.floor((inima?.length ?? 0) / 2));
  const puls = inima?.[minut] ?? null, ture = a.fisa.laps ?? [];
  const zone = <Zone antr={[a]} repere={repere} />;
  const coloane = ([
    ['Timp', (t) => t.seconds ? durata(t.seconds) : '–', true], ['Distanță', (t) => t.meters ? t.meters < 1000 ? `${Math.round(t.meters)} m` : km(t.meters / 1000) : '–', ture.some((t) => t.meters)],
    ['Ritm', ritmTura, ture.some((t) => ritmTura(t) !== '–')], ['Puls', (t) => t.bpm ? `${t.bpm}${t.max ? ` / ${t.max}` : ''}` : '–', ture.some((t) => t.bpm)],
    ['Putere', (t) => t.power ? `${t.power} W` : '–', ture.some((t) => t.power)], ['Cadență', (t) => t.cadence ? String(t.cadence) : '–', ture.some((t) => t.cadence)],
  ] as [string, (t: Tura) => string, unknown][]).filter(([, , are]) => are);
  return <Dialog titlu={a.nume} clasa={`${tab.dialog} ${styles.fisa}`} onInchide={inchide}>
    <div className={styles.trup}>
      <div className={styles.cap}><p className={styles.cand}>{ziNume(zi)}, {ziData(zi)}, ora {ceas(a.start / 60)}</p>
        <Button compact variant="secondary" size="small" onClick={inchide}>Închide</Button></div>
      <Cifre cifre={cifre(a)} />
      {inima && <section><div className={styles.cap}><h3 className={suprafete.titlu}>Pulsul, minut cu minut</h3><b>minutul {minut + 1}: {puls ?? 'fără puls'}</b></div>
        <Grafic axa={axa(valori(inima), 20)} linii={[{ valori: inima, lime: true }]} treapta={String} ales={minut} muta={setMinut} eticheta="Minutul din antrenament"
          citit={`minutul ${minut + 1}, ${puls === null ? 'fără puls' : `puls ${puls}`}`} etichete={['start', `minutul ${Math.round(inima.length / 2)}`, `minutul ${inima.length}`]} /></section>}
      {repere && (inima || a.bpm) && <section><h3 className={suprafete.titlu}>În ce zone ai lucrat</h3>{zone}</section>}
      {ture.length > 0 && <section><h3 className={suprafete.titlu}>Ture</h3>
        <Tabel nume="Ture" cap={['Tura', ...coloane.map(([nume]) => nume)]} randuri={ture.map((t, k) => ({ cheie: String(k), celule: [numeTura(t, k), ...coloane.map(([, arata]) => arata(t))] }))} /></section>}
    </div>
  </Dialog>;
}
