import sticla from './Sticla.module.css';
import styles from './Grafic.module.css';

type Linie = { valori: (number | null)[]; lime?: boolean };
const r1 = (x: number) => Math.round(x * 10) / 10;

/** Unul sau două șiruri pe aceeași axă, cu un fir pe care îl muți. Un gol în date rămâne gol. */
export function Grafic({ axa, linii, banda, treapta, ales, muta, eticheta, citit, etichete }: {
  axa: { jos: number; sus: number; trepte: number[] }; linii: Linie[]; banda?: [number, number] | null;
  treapta: (v: number) => string; ales: number; muta: (i: number) => void; eticheta: string; citit: string; etichete: string[];
}) {
  const n = Math.max(...linii.map((l) => l.valori.length));
  const x = (i: number) => (i + 0.5) / n, y = (v: number) => Math.max(0, Math.min(1, (v - axa.jos) / (axa.sus - axa.jos)));
  const la = (f: number) => `${r1(f * 100)}%`;
  const bucati = (valori: Linie['valori']) => {
    const gata: number[][] = [];
    valori.forEach((v, i) => { if (v === null) return; if (valori[i - 1] == null) gata.push([]); gata[gata.length - 1].push(i); });
    return gata.map((b) => ({ de: r1(x(b[0]) * 1000), la: r1(x(b[b.length - 1]) * 1000), drum: b.map((i) => `${r1(x(i) * 1000)} ${r1(1000 - y(valori[i]!) * 1000)}`).join('L') }));
  };
  return <>
    <div className={styles.grafic}>
      {axa.trepte.map((t) => <div key={t} aria-hidden="true" className={styles.treapta} style={{ bottom: la(y(t)) }}><span>{treapta(t)}</span></div>)}
      {banda && <div aria-hidden="true" className={`${styles.banda} ${sticla.curge}`} style={{ bottom: la(y(banda[0])), height: la(y(banda[1]) - y(banda[0])) }} />}
      <svg aria-hidden="true" viewBox="0 0 1000 1000" preserveAspectRatio="none">
        {linii.map(({ valori, lime }, k) => {
          const b = bucati(valori);
          return <g key={k}>
            {lime && <path data-rol="plin" className={sticla.linie} d={b.map((q) => `M${q.de} 1000L${q.drum}L${q.la} 1000Z`).join('')} />}
            {/* O singură valoare între două goluri: un punct, desenat de capetele rotunde ale liniei. */}
            <path data-rol={lime && 'lime'} className={sticla.linie} d={b.map((q) => `M${q.drum}${q.de === q.la ? 'h.1' : ''}`).join('')} />
          </g>;
        })}
      </svg>
      <div aria-hidden="true" className={styles.fir} style={{ left: la(x(ales)) }} />
      {linii.map(({ valori, lime }, k) => valori[ales] != null && <div key={k} aria-hidden="true" data-rol={lime && 'lime'} className={styles.varf} style={{ left: la(x(ales)), bottom: la(y(valori[ales])) }} />)}
      <input className={styles.axa} type="range" min="0" max={n - 1} step="1" value={ales} aria-label={eticheta} aria-valuetext={citit} onChange={(e) => muta(Number(e.target.value))} />
    </div>
    <div aria-hidden="true" className={styles.etichete}>{etichete.map((t, i) => <span key={i}>{t}</span>)}</div>
  </>;
}
