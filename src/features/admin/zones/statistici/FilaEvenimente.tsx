import styles from './EcranStatistici.module.css';
import { Icon } from '../../../../shared/ui/Icon';
import { useMemo } from 'react';
import { statisticiEvenimente, type InscrisStat } from './calcul';
import type { Configurare, Sectiune } from './configurare';
import { Clasament, GraficEditii, virgula } from './Grafice';
import { Antet, Cifra, comuta, descarca } from './parti';
import { Button } from '../../../../shared/ui/Button';
import { Card } from '../../../../shared/ui/Card';
import { Segmente } from '../../../../shared/ui/Segmente';

/** Edițiile evenimentului: filtrul de ediții, cifrele, graficul pe ediții și cei mai fideli. */
export const FilaEvenimente = ({ inscrisi, eroare, config, schimba, vede }: {
  inscrisi: InscrisStat[] | null;
  eroare: boolean;
  config: Configurare;
  schimba: (parte: Partial<Configurare>) => void;
  vede: (s: Sectiune) => boolean;
}) => {
  const toate = useMemo(() => [...new Set((inscrisi ?? []).map((r) => r.editie))].sort((a, b) => a - b), [inscrisi]);
  const ev = useMemo(() => (inscrisi ? statisticiEvenimente(inscrisi, config.editii) : null), [inscrisi, config.editii]);

  if (!ev) {
    return (
      <p className={styles.gol} role="status">{eroare ? 'Nu s-au putut încărca edițiile.' : 'Se încarcă edițiile…'}</p>
    );
  }
  const fataCheckIn = ev.editii.every((e) => e.prezenti === null);
  const ales = config.editii.length ? `edițiile ${[...config.editii].sort((a, b) => a - b).join(', ')}` : 'toate edițiile';

  return (
    <>
      <section className={styles.filtre} aria-label="Filtre">
        <div className={styles.filtruSimplu}>
          <span className={styles.rezumatTitlu}>Ediții</span>
          <Segmente multe eticheta="Edițiile">
            {toate.map((e) => (
              <button key={e} type="button" aria-pressed={config.editii.includes(e)}
                onClick={() => schimba({ editii: comuta(config.editii, e) })}>{e}</button>
            ))}
          </Segmente>
          <span className={styles.rezumatFiltre} aria-live="polite">{ales}</span>
          <Button compact variant="ghost" data-css="admin-btn-ghost" disabled={!config.editii.length}
            onClick={() => schimba({ editii: [] })}>Toate edițiile</Button>
        </div>
      </section>

      {vede('cifre') && (
        <section aria-labelledby="stat-ev-cifre" className={styles.grupCifre}>
          <h3 id="stat-ev-cifre" className={styles.eticheta}>În edițiile alese</h3>
          <dl className={styles.cifre} data-coloane="4">
            <Cifra eticheta="oameni la evenimente" valoare={ev.oameni}>
              <span className={styles.sub}>{ev.inscrieri} înscrieri în {ev.editii.length} ediții</span>
            </Cifra>
            <Cifra eticheta="au venit la cel puțin două ediții" valoare={ev.revin}>
              <span className={styles.sub}>{ev.oameni ? `${Math.round((ev.revin / ev.oameni) * 100)}% dintre ei` : ''}</span>
            </Cifra>
            <Cifra eticheta="înscriși la o ediție, în medie" valoare={ev.editii.length ? virgula(ev.inscrieri / ev.editii.length) : '—'} />
            <Cifra eticheta="cea mai mare ediție" valoare={ev.record?.inscrisi ?? '—'} record>
              <span className={styles.sub}>{ev.record ? `ediția ${ev.record.editie}` : ''}</span>
            </Cifra>
          </dl>
        </section>
      )}

      {vede('editii') && ev.editii.length > 0 && (
        <Card as="section" className={styles.card} aria-labelledby="stat-editii">
          <Antet id="stat-editii" titlu="Evenimentele, ediție cu ediție" sub="Aceeași persoană = același email, la oricare ediție.">
            <Button compact variant="ghost" data-css="admin-btn-ghost" onClick={() => descarca('run-lift-editii.csv', [
              ['Ediția', 'Înscriși', 'Au venit', 'Noi', 'Reveniți'],
              ...ev.editii.map((e) => [String(e.editie), String(e.inscrisi), e.prezenti == null ? '' : String(e.prezenti), String(e.noi), String(e.revenire)]),
            ])}><Icon nume="descarca" marime={18} />Export CSV</Button>
          </Antet>
          <GraficEditii editii={ev.editii} record={ev.record?.editie ?? null} />
          <details className={styles.tabelPliat}>
            <summary>Tabelul pe ediții</summary>
            <div className={styles.tabelWrap}>
              <table className={styles.tabel}>
                <thead><tr><th>Ediția</th><th>Înscriși</th><th>Au venit</th><th>Noi</th><th>Reveniți</th></tr></thead>
                <tbody>
                  {[...ev.editii].reverse().map((e) => (
                    <tr key={e.editie} data-record={e === ev.record ? '' : undefined}>
                      <th scope="row">Ediția {e.editie}{e === ev.record ? ' · record' : ''}</th>
                      <td>{e.inscrisi}</td>
                      <td>{e.prezenti ?? '—'}</td>
                      <td>{e.noi}</td>
                      <td>{e.revenire}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
          {fataCheckIn && (
            <p className={styles.nota}>
              „Au venit” rămâne gol până când bifați prezența la check-in (Evenimente → Participanți). Fără ea știm doar cine s-a înscris.
            </p>
          )}
        </Card>
      )}

      {vede('fideli') && ev.fideli.length > 0 && (
        <Card as="section" className={styles.card} aria-labelledby="stat-fideli">
          <Antet id="stat-fideli" titlu="Cei mai fideli" sub="La câte ediții alese au fost." />
          <Clasament eticheta="Cei mai fideli"
            randuri={ev.fideli.slice(0, config.top).map((p) => ({ cheie: p.nume + p.editii, nume: p.nume, valoare: p.editii, text: `${p.editii} ediții` }))} />
        </Card>
      )}
    </>
  );
};
