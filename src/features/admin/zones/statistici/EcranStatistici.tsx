import adminStyles from '../../components/AdminStyles.module.css';
import adminRoot from '../../components/RadacinaAdmin.module.css';
import sharedSala from '../antrenamente/SalaStyles.module.css';
import styles from './EcranStatistici.module.css';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useSala } from '../antrenamente/useSala';
import { useAdminResource } from '../../data/useAdminResource';
import { listEditions, listRegistrations, type AdminRegistration } from '../evenimente/api';
import { toCsv } from '../../../../shared/lib/csv';
import { dataScurtaAn, statisticiEvenimente, statisticiGrup } from './calcul';
import { Clasament, GraficEditii, GraficPerioade, Tendinta, virgula } from './Grafice';
import {
  IMPLICIT, MASURI, PERIOADE, SECTIUNI, ZILE_FILTRU, filtreActive, filtruGrup, incarcaConfigurare, interval,
  salveazaConfigurare, type Configurare, type Masura, type Sectiune,
} from './configurare';

/** Toate edițiile, cu înscrișii lor: o cerere pentru listă, apoi câte una pe ediție. */
const incarcaToateEditiile = async (token: string, signal: AbortSignal): Promise<AdminRegistration[]> => {
  const editii = await listEditions(token, signal);
  const liste = await Promise.all(editii.map((e) => listRegistrations(token, e.editie, signal)));
  return liste.flat();
};

const descarca = (nume: string, randuri: string[][]) => {
  const blob = new Blob(['\ufeff' + toCsv(randuri)], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = nume;
  a.click();
  URL.revokeObjectURL(a.href);
};

const comuta = <T,>(lista: T[], v: T) => (lista.includes(v) ? lista.filter((x) => x !== v) : [...lista, v]);

const UNITATE: Record<Masura, string> = {
  medie: 'oameni în medie',
  oameni: 'oameni diferiți',
  prezente: 'prezențe',
  antrenamente: 'antrenamente',
  noi: 'oameni noi',
};

/** Pe telefon filtrele pornesc strânse, ca cifrele să se vadă fără derulare. */
const filtreDeschiseLaStart = () =>
  typeof window === 'undefined' || typeof window.matchMedia !== 'function' || !window.matchMedia('(max-width: 720px)').matches;

const Antet = ({ id, titlu, sub, children }: { id: string; titlu: string; sub?: ReactNode; children?: ReactNode }) => (
  <header className={styles.antetSectiune}>
    <div>
      <h3 id={id}>{titlu}</h3>
      {sub && <p className={styles.subtitlu}>{sub}</p>}
    </div>
    {children && <div className={styles.unelte}>{children}</div>}
  </header>
);

export const EcranStatistici = () => {
  const { date, eroare } = useSala();
  const evenimente = useAdminResource(incarcaToateEditiile, null, { queryKey: ['statistici', 'editii'] });
  const [config, setConfig] = useState<Configurare>(incarcaConfigurare);
  const [aleasa, setAleasa] = useState<string | null>(null);
  const [personalizare, setPersonalizare] = useState(false);
  const [filtreDeschise, setFiltreDeschise] = useState(filtreDeschiseLaStart);

  useEffect(() => salveazaConfigurare(config), [config]);
  const schimba = (parte: Partial<Configurare>) => {
    setConfig((c) => ({ ...c, ...parte }));
    setAleasa(null);
  };
  const vede = (s: Sectiune) => config.sectiuni.includes(s);

  const grup = useMemo(
    () => (date ? statisticiGrup(date.antrenamente, date.raspunsuri, date.membri, date.azi, filtruGrup(config, date.azi), config.grupare) : null),
    [date, config]
  );
  const toateEditiile = useMemo(
    () => [...new Set((evenimente.date ?? []).map((r) => r.editie))].sort((a, b) => a - b),
    [evenimente.date]
  );
  const ev = useMemo(
    () => (evenimente.date ? statisticiEvenimente(evenimente.date, config.editii) : null),
    [evenimente.date, config.editii]
  );

  if (!grup || !date) {
    return (
      <p className={adminStyles['admin-config-hint']} role="status">
        {eroare ? 'Nu s-au putut încărca statisticile. Reîncearcă peste câteva secunde.' : 'Se încarcă…'}
      </p>
    );
  }

  const record = grup.topAntrenamente[0];
  const perioadaAleasa = grup.perioade.find((p) => p.cheie === aleasa) ?? null;
  const fataCheckIn = ev && ev.editii.every((e) => e.prezenti === null);
  const active = filtreActive(config);
  const { de, pana } = interval(config, date.azi);
  const descriere = [
    PERIOADE.find(([p]) => p === config.perioada)![1].replace('…', ''),
    config.perioada === 'alta' ? `${de ? dataScurtaAn(de) : 'început'} – ${pana ? dataScurtaAn(pana) : 'azi'}` : null,
    config.zile.length ? ZILE_FILTRU.filter(([z]) => config.zile.includes(z)).map(([, e]) => e).join(', ') : null,
    config.membri === 'activi' ? 'doar membrii activi' : null,
    config.organizatori ? 'cu organizatorii' : null,
  ].filter(Boolean).join(' · ');
  const unitate = config.grupare === 'luna' ? 'lună' : 'săptămână';
  const numeMasura = MASURI.find(([m]) => m === config.masura)![1];
  const cuDate = grup.perioade.filter((p) => p.antrenamente > 0);
  const rezumatEditii = config.editii.length ? `edițiile ${[...config.editii].sort((a, b) => a - b).join(', ')}` : '';
  const csvPerioade = () => descarca(`run-lift-grup-pe-${config.grupare === 'luna' ? 'luni' : 'saptamani'}.csv`, [
    [config.grupare === 'luna' ? 'Luna' : 'Săptămâna (luni)', 'Antrenamente', 'Prezențe', 'Media', 'Oameni diferiți', 'Noi', 'N-au mai venit'],
    ...grup.perioade.map((l) => [l.cheie, String(l.antrenamente), String(l.prezente), virgula(l.medie), String(l.oameni), String(l.noi), String(l.pierduti)]),
  ]);

  return (
    <div className={sharedSala['admin-sala'] + ' ' + styles.ecran}>
      <details className={styles.filtre} open={filtreDeschise} onToggle={(e) => setFiltreDeschise(e.currentTarget.open)}>
        <summary className={styles.rezumat}>
          <span className={styles.rezumatTitlu}>Filtre{active ? <span className={styles.numar}>{active}</span> : null}</span>
          <span className={styles.rezumatFiltre} aria-live="polite">{[descriere, rezumatEditii].filter(Boolean).join(' · ')}</span>
        </summary>
        <div className={styles.corpFiltre}>
          <div className={styles.rand}>
            <label className={styles.camp}>
              <span>Perioada</span>
              <select value={config.perioada} onChange={(e) => schimba({ perioada: e.target.value as Configurare['perioada'] })}>
                {PERIOADE.map(([p, eticheta]) => <option key={p} value={p}>{eticheta}</option>)}
              </select>
            </label>
            {config.perioada === 'alta' && (
              <>
                <label className={styles.camp}>
                  <span>De la</span>
                  <input type="date" value={config.de} max={config.pana || date.azi} onChange={(e) => schimba({ de: e.target.value })} />
                </label>
                <label className={styles.camp}>
                  <span>Până la</span>
                  <input type="date" value={config.pana} min={config.de || undefined} max={date.azi} onChange={(e) => schimba({ pana: e.target.value })} />
                </label>
              </>
            )}
            <label className={styles.camp}>
              <span>Membri</span>
              <select value={config.membri} onChange={(e) => schimba({ membri: e.target.value === 'activi' ? 'activi' : 'toti' })}>
                <option value="toti">Toți, și cei plecați</option>
                <option value="activi">Doar membrii activi acum</option>
              </select>
            </label>
            <div className={styles.camp}>
              <span>Zile</span>
              <div className={styles.segmente} role="group" aria-label="Zilele antrenamentelor">
                {ZILE_FILTRU.map(([z, eticheta]) => (
                  <button key={z} type="button" aria-pressed={config.zile.includes(z)}
                    onClick={() => schimba({ zile: comuta(config.zile, z) })}>{eticheta}</button>
                ))}
              </div>
            </div>
            {toateEditiile.length > 0 && (
              <div className={styles.camp}>
                <span>Ediții</span>
                <div className={styles.segmente} role="group" aria-label="Edițiile">
                  {toateEditiile.map((e) => (
                    <button key={e} type="button" aria-pressed={config.editii.includes(e)}
                      onClick={() => schimba({ editii: comuta(config.editii, e) })}>{e}</button>
                  ))}
                </div>
              </div>
            )}
          </div>
          <div className={styles.randJos}>
            <label className={styles.bifa}>
              <input type="checkbox" checked={config.organizatori} onChange={(e) => schimba({ organizatori: e.target.checked })} />
              Include organizatorii
            </label>
            <div className={styles.unelte}>
              <button type="button" className={adminRoot['admin-btn-ghost']} aria-expanded={personalizare}
                onClick={() => setPersonalizare((v) => !v)}>Personalizează</button>
              <button type="button" className={adminRoot['admin-btn-ghost']} disabled={active === 0}
                onClick={() => schimba({ perioada: 'tot', de: '', pana: '', zile: [], membri: 'toti', organizatori: false, editii: [] })}>
                Resetează filtrele{active ? ` (${active})` : ''}
              </button>
            </div>
          </div>
          {personalizare && (
            <fieldset className={styles.personalizare}>
              <legend>Ce arată ecranul</legend>
              <div className={styles.bife}>
                {SECTIUNI.map(([s, eticheta]) => (
                  <label key={s} className={styles.bifaChip}>
                    <input type="checkbox" checked={vede(s)} onChange={() => schimba({ sectiuni: comuta(config.sectiuni, s) })} />
                    {eticheta}
                  </label>
                ))}
              </div>
              <div className={styles.randJos}>
                <label className={styles.campInline}>
                  <span>Rânduri în liste</span>
                  <select value={config.top} onChange={(e) => schimba({ top: Number(e.target.value) })}>
                    {[5, 10, 20].map((n) => <option key={n} value={n}>{n}</option>)}
                  </select>
                </label>
                <button type="button" className={adminRoot['admin-btn-ghost']} onClick={() => schimba({ ...IMPLICIT })}>
                  Înapoi la setările implicite
                </button>
              </div>
            </fieldset>
          )}
        </div>
      </details>

      {grup.antrenamente === 0 && (
        <p className={styles.gol} role="status">Niciun antrenament ținut în filtrul ales. Lărgește perioada sau scoate un filtru.</p>
      )}

      {vede('cifre') && (
        <section className={styles.cifreGrupuri} aria-labelledby="stat-total">
          <h3 id="stat-total" className={styles.ascuns}>În filtrul ales</h3>
          <div className={styles.grupCifre}>
            <h4>Grupul din parc</h4>
            <dl className={styles.cifre} data-coloane="5">
              <div className={styles.cifra}>
                <dt>antrenamente în parc</dt>
                <dd>{grup.antrenamente}</dd>
                <span className={styles.sub}>{grup.prima ? 'din ' + dataScurtaAn(grup.prima) : '—'}</span>
              </div>
              <div className={styles.cifra}>
                <dt>oameni diferiți la antrenamente</dt>
                <dd>{grup.oameni}</dd>
                <span className={styles.sub}>{grup.prezente} prezențe în total</span>
              </div>
              <div className={styles.cifra}>
                <dt>oameni la un antrenament, în medie</dt>
                <dd>{virgula(grup.medie)}</dd>
                <Tendinta valori={cuDate.map((p) => p.medie)} eticheta={`Media pe ${unitate === 'lună' ? 'luni' : 'săptămâni'}, ultima ${virgula(cuDate[cuDate.length - 1]?.medie ?? 0)}`} />
              </div>
              <div className={styles.cifra} data-record="">
                <dt>cel mai plin antrenament</dt>
                <dd>{record?.oameni ?? 0}</dd>
                <span className={styles.sub}>{record ? dataScurtaAn(record.data) : '—'}</span>
              </div>
              <div className={styles.cifra}>
                <dt>cea mai bună {unitate}</dt>
                <dd>{grup.ceaMaiBuna ? virgula(grup.ceaMaiBuna.medie) : '—'}</dd>
                <span className={styles.sub}>{grup.ceaMaiBuna ? `oameni în medie, ${grup.ceaMaiBuna.eticheta}` : ''}</span>
              </div>
            </dl>
          </div>
          <div className={styles.grupCifre}>
            <h4>Evenimente</h4>
            <dl className={styles.cifre} data-coloane="1">
              <div className={styles.cifra}>
                <dt>oameni la evenimente</dt>
                <dd>{ev ? ev.oameni : '…'}</dd>
                <span className={styles.sub}>{ev ? `${ev.inscrieri} înscrieri în ${ev.editii.length} ediții` : 'se încarcă'}</span>
              </div>
              <div className={styles.cifra}>
                <dt>au venit la cel puțin două ediții</dt>
                <dd>{ev ? ev.revin : '…'}</dd>
                <span className={styles.sub}>{ev && ev.oameni ? `${Math.round((ev.revin / ev.oameni) * 100)}% dintre ei` : ''}</span>
              </div>
            </dl>
          </div>
          <p className={styles.nota}>
            În parc numărăm cine a apăsat „Vin” sau a fost bifat de un organizator, la antrenamentele ținute.
            {config.organizatori ? '' : ' Organizatorii nu intră în cifre.'}
          </p>
        </section>
      )}

      {vede('grafic') && grup.perioade.length > 0 && (
        <section className={styles.card} aria-labelledby="stat-perioade">
          <Antet id="stat-perioade" titlu={`${config.grupare === 'luna' ? 'Lună de lună' : 'Săptămână de săptămână'}, în parc`}
            sub={`Apasă pe o coloană ca să vezi antrenamentele din ${unitate === 'lună' ? 'luna' : 'săptămâna'} aceea.`}>
            <label className={styles.campInline}>
              <span>Arată</span>
              <select value={config.masura} onChange={(e) => setConfig((c) => ({ ...c, masura: e.target.value as Masura }))}>
                {MASURI.map(([m, eticheta]) => <option key={m} value={m}>{eticheta}</option>)}
              </select>
            </label>
            <div className={styles.segmente} role="group" aria-label="Grupează">
              {([['luna', 'Pe luni'], ['saptamana', 'Pe săptămâni']] as const).map(([g, eticheta]) => (
                <button key={g} type="button" aria-pressed={config.grupare === g} onClick={() => schimba({ grupare: g })}>{eticheta}</button>
              ))}
            </div>
          </Antet>
          <GraficPerioade perioade={grup.perioade} masura={config.masura} numeMasura={numeMasura} unitate={UNITATE[config.masura]}
            cea={grup.ceaMaiBuna?.cheie ?? null} aleasa={aleasa} onAlege={setAleasa} />
          {perioadaAleasa && (
            <div className={styles.detalii} aria-live="polite">
              <div className={styles.antetDetalii}>
                <h4>{perioadaAleasa.eticheta}: {perioadaAleasa.antrenamente} antrenamente, {perioadaAleasa.oameni} oameni diferiți, {perioadaAleasa.noi} noi</h4>
                <button type="button" className={adminRoot['admin-btn-ghost']} onClick={() => setAleasa(null)}>Închide</button>
              </div>
              <Clasament eticheta={`Antrenamentele din ${perioadaAleasa.eticheta}`}
                randuri={perioadaAleasa.sesiuni.map((s) => ({ cheie: s.id, nume: dataScurtaAn(s.data), valoare: s.oameni }))} />
            </div>
          )}
          <details className={styles.tabelPliat}>
            <summary>Tabelul pe {unitate === 'lună' ? 'luni' : 'săptămâni'}</summary>
            <div className={styles.tabelWrap}>
              <table className={styles.tabel}>
                <thead>
                  <tr><th>{config.grupare === 'luna' ? 'Luna' : 'Săptămâna'}</th><th>Antrenamente</th><th>Media</th><th>Oameni diferiți</th><th>Noi</th><th>N-au mai venit</th></tr>
                </thead>
                <tbody>
                  {[...grup.perioade].reverse().map((l) => (
                    <tr key={l.cheie} data-ales={l.cheie === aleasa ? '' : undefined}>
                      <th scope="row">{l.eticheta}</th>
                      <td>{l.antrenamente}</td>
                      <td>{virgula(l.medie)}</td>
                      <td>{l.oameni}</td>
                      <td>{l.noi}</td>
                      <td>{l.pierduti || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className={styles.nota}>
              „Noi” au venit prima dată atunci. „N-au mai venit”: ultima lor venire a fost atunci. Ambele se judecă pe tot istoricul, nu doar pe filtru.
            </p>
          </details>
          <div className={styles.subsol}>
            <span className={styles.nota}>Linia punctată e media perioadelor cu antrenamente.</span>
            <button type="button" className={adminRoot['admin-btn-ghost']} onClick={csvPerioade}>Export CSV</button>
          </div>
        </section>
      )}

      {(vede('top') || vede('zile') || vede('retentie')) && grup.antrenamente > 0 && (
        <div className={styles.doua}>
          {vede('top') && (
            <section className={styles.card} aria-labelledby="stat-top">
              <Antet id="stat-top" titlu="Cele mai pline antrenamente" sub="Câți oameni au venit." />
              <Clasament eticheta="Cele mai pline antrenamente"
                randuri={grup.topAntrenamente.slice(0, config.top).map((a) => ({ cheie: a.id, nume: dataScurtaAn(a.data), valoare: a.oameni }))} />
            </section>
          )}
          {(vede('zile') || vede('retentie')) && (
            <section className={styles.card} aria-label="Zile și retenție">
              {vede('zile') && (
                <>
                  <Antet id="stat-zile-titlu" titlu="Pe zile" sub="Câți oameni vin în medie, după ziua antrenamentului." />
                  <Clasament eticheta="Media pe zile"
                    randuri={grup.zile.map((z) => ({ cheie: z.zi, nume: `${z.zi} · ${z.antrenamente} antr.`, valoare: z.medie }))} />
                </>
              )}
              {vede('retentie') && grup.retentie && (
                <div className={vede('zile') ? styles.despartit : undefined}>
                  <Antet id="stat-retentie" titlu="Cine rămâne" sub="Oamenii care au început acum peste o lună." />
                  <Clasament eticheta="Cine rămâne" randuri={[
                    { cheie: 'noi', nume: 'au început', valoare: grup.retentie.noi, text: String(grup.retentie.noi) },
                    { cheie: 'luna', nume: 'au revenit în prima lună', valoare: grup.retentie.revenitDupaO_luna, text: String(grup.retentie.revenitDupaO_luna) },
                    { cheie: 'activi', nume: 'vin și în ultimele 30 de zile', valoare: grup.retentie.activi, text: String(grup.retentie.activi) },
                  ]} />
                </div>
              )}
            </section>
          )}
        </div>
      )}

      {vede('loiali') && grup.loiali.length > 0 && (
        <section className={styles.card} aria-labelledby="stat-loiali">
          <Antet id="stat-loiali" titlu="Cei mai constanți în parc"
            sub="Seria: săptămâni la rând cu cel puțin un antrenament. O săptămână fără antrenament ținut nu o rupe.">
            <button type="button" className={adminRoot['admin-btn-ghost']} onClick={() => descarca('run-lift-membri-constanti.csv', [
              ['Nume', 'Antrenamente', 'Cea mai lungă serie (săptămâni)', 'Prima dată', 'Ultima dată'],
              ...grup.loiali.map((m) => [m.nume, String(m.prezente), String(m.serie), m.prima, m.ultima]),
            ])}>Export CSV (toți)</button>
          </Antet>
          <div className={styles.tabelWrap}>
            <table className={styles.tabel}>
              <thead><tr><th>Nume</th><th>Antrenamente</th><th>Cea mai lungă serie</th><th>Din</th><th>Ultima dată</th></tr></thead>
              <tbody>
                {grup.loiali.slice(0, config.top).map((m) => (
                  <tr key={m.id}>
                    <th scope="row">{m.nume}</th>
                    <td>{m.prezente}</td>
                    <td>{m.serie} săpt.</td>
                    <td>{dataScurtaAn(m.prima)}</td>
                    <td>{dataScurtaAn(m.ultima)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {(vede('editii') || vede('fideli')) && (
        <section className={styles.card} aria-labelledby="stat-editii">
          <Antet id="stat-editii" titlu="Evenimentele, ediție cu ediție" sub="Aceeași persoană = același email, la oricare ediție.">
            {ev && (
              <button type="button" className={adminRoot['admin-btn-ghost']} onClick={() => descarca('run-lift-editii.csv', [
                ['Ediția', 'Înscriși', 'Au venit', 'Noi', 'Reveniți'],
                ...ev.editii.map((e) => [String(e.editie), String(e.inscrisi), e.prezenti == null ? '' : String(e.prezenti), String(e.noi), String(e.revenire)]),
              ])}>Export CSV</button>
            )}
          </Antet>
          {!ev ? (
            <p className={styles.nota} role="status">
              {evenimente.eroare ? 'Nu s-au putut încărca edițiile.' : 'Se încarcă edițiile…'}
            </p>
          ) : (
            <>
              {vede('editii') && (
                <>
                  {ev.editii.length > 0 && <GraficEditii editii={ev.editii} record={ev.record?.editie ?? null} />}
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
                </>
              )}
              {vede('fideli') && ev.fideli.length > 0 && (
                <div className={styles.despartit}>
                  <Antet id="stat-fideli" titlu="Cei mai fideli" sub="La câte ediții au venit." />
                  <Clasament eticheta="Cei mai fideli"
                    randuri={ev.fideli.slice(0, config.top).map((p) => ({ cheie: p.nume + p.editii, nume: p.nume, valoare: p.editii, text: `${p.editii} ediții` }))} />
                </div>
              )}
            </>
          )}
        </section>
      )}
    </div>
  );
};
