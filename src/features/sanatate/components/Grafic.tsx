import suprafete from './Suprafete.module.css';
import styles from './Grafic.module.css';

type Linie = { valori: (number | null)[]; lime?: boolean; /** Fiecare valoare e un punct, nelegat de vecini. */ puncte?: boolean };
type Banda = [number, number] | null;
const r1 = (x: number) => Math.round(x * 10) / 10;

/** Unul sau două șiruri pe aceeași axă, cu un fir pe care îl muți. Un gol în date rămâne gol. `benzi` e o bandă care se schimbă de la o zi la alta. */
export function Grafic({ axa, linii, banda, benzi, treapta, ales, muta, eticheta, citit, etichete }: {
  axa: { jos: number; sus: number; trepte: number[] }; linii: Linie[]; banda?: Banda; benzi?: Banda[];
  treapta: (v: number) => string; ales: number; muta: (i: number) => void; eticheta: string; citit: string; etichete: string[];
}) {
  const n = Math.max(...linii.map((l) => l.valori.length));
  const x = (i: number) => (i + 0.5) / n, y = (v: number) => Math.max(0, Math.min(1, (v - axa.jos) / (axa.sus - axa.jos)));
  const la = (f: number) => `${r1(f * 100)}%`;
  const laRand = (sir: readonly unknown[]) => {
    const gata: number[][] = [];
    sir.forEach((v, i) => { if (v === null) return; if (sir[i - 1] == null) gata.push([]); gata[gata.length - 1].push(i); });
    return gata;
  };
  const muchie = (b: number[], v: (i: number) => number) => b.map((i) => `${r1(x(i) * 1000)} ${r1(1000 - y(v(i)) * 1000)}`).join('L');
  const bucati = (valori: Linie['valori']) => laRand(valori).map((b) => ({ de: r1(x(b[0]) * 1000), la: r1(x(b[b.length - 1]) * 1000), drum: muchie(b, (i) => valori[i]!) }));
  return <>
    <div className={styles.grafic}>
      {axa.trepte.map((t) => <div key={t} aria-hidden="true" className={styles.treapta} style={{ bottom: la(y(t)) }}><span>{treapta(t)}</span></div>)}
      {banda && <div aria-hidden="true" className={`${styles.banda} ${suprafete.curge}`} style={{ bottom: la(y(banda[0])), height: la(y(banda[1]) - y(banda[0])) }} />}
      <svg aria-hidden="true" viewBox="0 0 1000 1000" preserveAspectRatio="none">
        {benzi && <path data-rol="banda" className={suprafete.linie} d={laRand(benzi).map((b) => `M${muchie(b, (i) => benzi[i]![1])}L${muchie([...b].reverse(), (i) => benzi[i]![0])}Z`).join('')} />}
        {linii.map(({ valori, lime, puncte }, k) => {
          if (puncte) return null;
          const b = bucati(valori);
          return <g key={k}>
            {lime && <path data-rol="plin" className={suprafete.linie} d={b.map((q) => `M${q.de} 1000L${q.drum}L${q.la} 1000Z`).join('')} />}
            {/* O singură valoare între două goluri: un punct, desenat de capetele rotunde ale liniei. */}
            <path data-rol={lime && 'lime'} className={suprafete.linie} d={b.map((q) => `M${q.drum}${q.de === q.la ? 'h.1' : ''}`).join('')} />
          </g>;
        })}
      </svg>
      {linii.map(({ valori, puncte }, k) => puncte && valori.map((v, i) => v !== null && <div key={`${k}-${i}`} aria-hidden="true" className={styles.punct} style={{ left: la(x(i)), bottom: la(y(v)) }} />))}
      <div aria-hidden="true" className={styles.fir} style={{ left: la(x(ales)) }} />
      {linii.map(({ valori, lime }, k) => valori[ales] != null && <div key={k} aria-hidden="true" data-rol={lime && 'lime'} className={styles.varf} style={{ left: la(x(ales)), bottom: la(y(valori[ales])) }} />)}
      <input className={styles.axa} type="range" min="0" max={n - 1} step="1" value={ales} aria-label={eticheta} aria-valuetext={citit} onChange={(e) => muta(Number(e.target.value))} />
    </div>
    <div aria-hidden="true" className={styles.etichete}>{etichete.map((t, i) => <span key={i}>{t}</span>)}</div>
  </>;
}
