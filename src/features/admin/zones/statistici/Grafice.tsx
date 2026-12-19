import { useState, type ReactNode } from 'react';
import styles from './Grafice.module.css';
import type { PerioadaGrup, StatisticiEvenimente } from './calcul';

export const virgula = (n: number) => String(Math.round(n * 10) / 10).replace('.', ',');

/** Pași rotunzi pe axă (1, 2, 5 × 10ⁿ), cam patru linii până la cel mai mare număr. */
const gradatii = (max: number): number[] => {
  if (max <= 0) return [0, 1];
  const brut = max / 4;
  const zece = 10 ** Math.floor(Math.log10(brut));
  const pas = [1, 2, 5, 10].map((m) => m * zece).find((p) => p >= brut) ?? 10 * zece;
  const sus = Math.ceil(max / pas) * pas;
  return Array.from({ length: Math.round(sus / pas) + 1 }, (_, i) => Number((i * pas).toFixed(6)));
};

/** Cu multe coloane, eticheta stă doar pe una din câteva, ca să nu se calce. */
const fiecareA = (n: number) => (n > 12 ? Math.ceil(n / 8) : 1);

type Citire = { titlu: string; valoare: string; detalii: string };

const Citire = ({ citire }: { citire: Citire }) => (
  <p className={styles.citire} aria-hidden="true">
    <strong>{citire.valoare}</strong>
    <span>{citire.titlu}</span>
    <span className={styles.citireDetalii}>{citire.detalii}</span>
  </p>
);

const Axa = ({ ticks, children, referinta }: { ticks: number[]; children: ReactNode; referinta?: { valoare: number; eticheta: string } }) => {
  const sus = ticks[ticks.length - 1] || 1;
  return (
    <div className={styles.plot} data-referinta={referinta ? '' : undefined}>
      <div className={styles.axa} aria-hidden="true">
        {ticks.map((t) => (
          <span key={t} className={styles.linie} style={{ bottom: `${(t / sus) * 100}%` }}>
            <span className={styles.tick}>{virgula(t)}</span>
          </span>
        ))}
        {referinta && referinta.valoare > 0 && (
          <span className={styles.referinta} style={{ bottom: `${(referinta.valoare / sus) * 100}%` }}>
            <span>{referinta.eticheta}</span>
          </span>
        )}
      </div>
      {children}
    </div>
  );
};

/**
 * Coloanele pe perioade, pentru o singură măsură. Fiecare coloană e un buton
 * cât toată înălțimea (ținta e mai mare decât bara); alegerea ei deschide
 * antrenamentele perioadei. Deasupra, o citire arată perioada de sub cursor
 * sau de sub focus; fără ea, pe cea aleasă sau pe ultima.
 */
export const GraficPerioade = ({ perioade, masura, numeMasura, unitate, cea, aleasa, onAlege }: {
  perioade: PerioadaGrup[];
  masura: keyof Pick<PerioadaGrup, 'medie' | 'oameni' | 'prezente' | 'antrenamente' | 'noi'>;
  numeMasura: string;
  unitate: string;
  cea: string | null;
  aleasa: string | null;
  onAlege: (cheie: string | null) => void;
}) => {
  const [sub, setSub] = useState<string | null>(null);
  const valori = perioade.map((p) => p[masura]);
  const ticks = gradatii(Math.max(0, ...valori));
  const sus = ticks[ticks.length - 1] || 1;
  const cuDate = perioade.filter((p) => p.antrenamente > 0);
  const media = cuDate.length ? cuDate.reduce((s, p) => s + p[masura], 0) / cuDate.length : 0;
  const maxim = Math.max(...valori);
  const pas = fiecareA(perioade.length);
  const ultima = perioade[perioade.length - 1];
  const arata = perioade.find((p) => p.cheie === sub) ?? perioade.find((p) => p.cheie === aleasa) ?? ultima;
  const titlu = (p: PerioadaGrup) => `${p.eticheta}: ${virgula(p[masura])} ${unitate} · ${p.antrenamente} antrenamente`;

  return (
    <div className={styles.grafic}>
      {arata && (
        <Citire citire={{
          valoare: arata.antrenamente ? virgula(arata[masura]) : '–',
          titlu: `${unitate}, ${arata.eticheta}${arata.cheie === cea ? ' · cea mai bună' : ''}`,
          detalii: `${arata.antrenamente} antrenamente · ${arata.oameni} oameni diferiți · ${arata.noi} noi`,
        }} />
      )}
      <Axa ticks={ticks} referinta={{ valoare: media, eticheta: `media ${virgula(media)}` }}>
        <div className={styles.coloane} role="list" aria-label={`${numeMasura}, pe perioade`} onPointerLeave={() => setSub(null)}>
          {perioade.map((p, i) => {
            const v = p[masura];
            const eticheta = i % pas === 0 || p === ultima || p.cheie === aleasa;
            const cuValoare = p.antrenamente > 0 && ((v === maxim && v > 0) || p === ultima || p.cheie === aleasa);
            return (
              <button key={p.cheie} type="button" role="listitem" className={styles.coloana}
                aria-label={titlu(p)} aria-pressed={aleasa === p.cheie}
                data-sub={sub === p.cheie ? '' : undefined}
                onPointerEnter={() => setSub(p.cheie)} onFocus={() => setSub(p.cheie)} onBlur={() => setSub(null)}
                onClick={() => onAlege(aleasa === p.cheie ? null : p.cheie)}>
                <span className={styles.stalp} style={{ height: `${(v / sus) * 100}%` }}>
                  {cuValoare && <span className={styles.valoare}>{virgula(v)}</span>}
                  <span className={styles.bara} data-cea={p.cheie === cea ? '' : undefined} />
                </span>
                <span className={styles.eticheta} data-ascunsa={eticheta ? undefined : ''}>{p.eticheta}</span>
              </button>
            );
          })}
        </div>
      </Axa>
    </div>
  );
};

/**
 * Edițiile ca o coloană împărțită: jos cei care reveneau, deasupra cei noi.
 * Totalul înscrișilor stă pe capăt; tabelul de sub grafic are toate cifrele.
 */
export const GraficEditii = ({ editii, record }: { editii: StatisticiEvenimente['editii']; record: number | null }) => {
  const [sub, setSub] = useState<number | null>(null);
  const ticks = gradatii(Math.max(0, ...editii.map((e) => e.inscrisi)));
  const sus = ticks[ticks.length - 1] || 1;
  const arata = editii.find((e) => e.editie === sub) ?? editii[editii.length - 1];
  return (
    <div className={styles.grafic}>
      <div className={styles.legenda}>
        <span><i className={styles.cheieRevin} />Reveniți</span>
        <span><i className={styles.cheieNoi} />Noi</span>
      </div>
      {arata && (
        <Citire citire={{
          valoare: String(arata.inscrisi),
          titlu: `înscriși, ediția ${arata.editie}${arata.editie === record ? ' · record' : ''}`,
          detalii: `${arata.revenire} reveniți · ${arata.noi} noi${arata.prezenti == null ? '' : ` · ${arata.prezenti} au venit`}`,
        }} />
      )}
      <Axa ticks={ticks}>
        <div className={styles.coloane} role="list" aria-label="Înscriși pe ediții" onPointerLeave={() => setSub(null)}>
          {editii.map((e) => (
            <div key={e.editie} role="listitem" tabIndex={0} className={styles.coloana}
              aria-label={`Ediția ${e.editie}: ${e.inscrisi} înscriși, ${e.revenire} reveniți, ${e.noi} noi`}
              data-sub={sub === e.editie ? '' : undefined}
              onPointerEnter={() => setSub(e.editie)} onFocus={() => setSub(e.editie)} onBlur={() => setSub(null)}>
              <span className={styles.stalp} style={{ height: `${(e.inscrisi / sus) * 100}%` }}>
                <span className={styles.valoare}>{e.inscrisi}</span>
                <span className={styles.stiva}>
                  {e.noi > 0 && <span className={styles.parteNoi} style={{ height: `calc(${(e.noi / (e.inscrisi || 1)) * 100}% - ${e.revenire ? 1 : 0}px)` }} />}
                  {e.revenire > 0 && <span className={styles.parteRevin} style={{ height: `calc(${(e.revenire / (e.inscrisi || 1)) * 100}% - ${e.noi ? 1 : 0}px)` }} />}
                </span>
              </span>
              <span className={styles.eticheta} data-record={e.editie === record ? '' : undefined}>Ed. {e.editie}</span>
            </div>
          ))}
        </div>
      </Axa>
    </div>
  );
};

/** Un clasament: eticheta, o bară subțire cât valoarea și numărul la capăt. */
export const Clasament = ({ randuri, eticheta }: {
  randuri: { cheie: string; nume: string; valoare: number; text?: string }[];
  eticheta: string;
}) => {
  const max = Math.max(1, ...randuri.map((r) => r.valoare));
  return (
    <ol className={styles.clasament} aria-label={eticheta}>
      {randuri.map((r) => (
        <li key={r.cheie}>
          <span className={styles.nume}>{r.nume}</span>
          <span className={styles.pista} aria-hidden="true"><span style={{ width: `${(r.valoare / max) * 100}%` }} /></span>
          <strong>{r.text ?? virgula(r.valoare)}</strong>
        </li>
      ))}
    </ol>
  );
};

/** Linia mică dintr-o cifră mare: cum a mers pe perioade, cu ultimul punct marcat. */
export const Tendinta = ({ valori, eticheta }: { valori: number[]; eticheta: string }) => {
  if (valori.length < 2) return null;
  const max = Math.max(...valori) || 1;
  const min = Math.min(...valori);
  const l = 96, h = 28, p = 4;
  const pct = valori.map((v, i) => [
    p + (i / (valori.length - 1)) * (l - 2 * p),
    h - p - ((v - min) / (max - min || 1)) * (h - 2 * p),
  ] as const);
  const [ux, uy] = pct[pct.length - 1];
  return (
    <svg className={styles.tendinta} viewBox={`0 0 ${l} ${h}`} width={l} height={h} role="img" aria-label={eticheta}>
      <polyline points={pct.map(([x, y]) => `${x},${y}`).join(' ')} />
      <circle cx={ux} cy={uy} r={3.5} />
    </svg>
  );
};
