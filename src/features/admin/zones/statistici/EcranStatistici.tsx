import adminStyles from '../../components/AdminStyles.module.css';
import adminRoot from '../../components/RadacinaAdmin.module.css';
import sharedSala from '../antrenamente/SalaStyles.module.css';
import styles from './EcranStatistici.module.css';
import { useEffect, useMemo, useState } from 'react';
import { useSala } from '../antrenamente/useSala';
import { useAdminResource } from '../../data/useAdminResource';
import { listEditions, listRegistrations, type AdminRegistration } from '../evenimente/api';
import { toCsv } from '../../../../shared/lib/csv';
import { dataScurtaAn, statisticiEvenimente, statisticiGrup, type PerioadaGrup } from './calcul';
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

const virgula = (n: number) => String(n).replace('.', ',');
const comuta = <T,>(lista: T[], v: T) => (lista.includes(v) ? lista.filter((x) => x !== v) : [...lista, v]);

const UNITATE: Record<Masura, string> = {
  medie: 'oameni în medie',
  oameni: 'oameni diferiți',
  prezente: 'prezențe',
  antrenamente: 'antrenamente',
  noi: 'oameni noi',
};

/**
 * Bare pentru măsura aleasă. O bară e un buton: alegerea ei deschide
 * detaliile perioadei sub grafic. Valoarea stă deasupra barei.
 */
const Grafic = ({ perioade, masura, cea, aleasa, onAlege }: {
  perioade: PerioadaGrup[]; masura: Masura; cea: string | null; aleasa: string | null; onAlege: (cheie: string | null) => void;
}) => {
  const max = Math.max(1, ...perioade.map((p) => p[masura]));
  return (
    <div className={styles.grafic} role="list" aria-label={`${MASURI.find(([m]) => m === masura)![1]}, pe perioade`}>
      {perioade.map((p) => {
        const valoare = p[masura];
        const titlu = `${p.eticheta}: ${virgula(valoare)} ${UNITATE[masura]} · ${p.antrenamente} antrenamente`;
        return (
          <button key={p.cheie} type="button" role="listitem" className={styles.coloana} title={titlu} aria-label={titlu}
            aria-pressed={aleasa === p.cheie} onClick={() => onAlege(aleasa === p.cheie ? null : p.cheie)}>
            <span className={styles.valoare}>{p.antrenamente ? virgula(valoare) : '–'}</span>
            <span className={styles.bara} data-cea={p.cheie === cea ? '' : undefined} style={{ height: `${(valoare / max) * 100}%` }} />
            <span className={styles.eticheta}>{p.eticheta}</span>
          </button>
        );
      })}
    </div>
  );
};

export const EcranStatistici = () => {
  const { date, eroare } = useSala();
  const evenimente = useAdminResource(incarcaToateEditiile, null, { queryKey: ['statistici', 'editii'] });
  const [config, setConfig] = useState<Configurare>(incarcaConfigurare);
  const [aleasa, setAleasa] = useState<string | null>(null);
  const [personalizare, setPersonalizare] = useState(false);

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

  return (
    <div className={sharedSala['admin-sala'] + ' ' + styles.ecran}>
      <section className={styles.filtre} aria-label="Filtre">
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
          <label className={styles.bifa}>
            <input type="checkbox" checked={config.organizatori} onChange={(e) => schimba({ organizatori: e.target.checked })} />
            Include organizatorii
          </label>
        </div>
        <div className={styles.rand}>
          <div className={styles.grupChips} role="group" aria-label="Zilele antrenamentelor">
            <span className={styles.etichetaGrup}>Zile</span>
            {ZILE_FILTRU.map(([z, eticheta]) => (
              <button key={z} type="button" className={`${sharedSala['admin-sala-filtru']}${config.zile.includes(z) ? ' activ' : ''}`}
                aria-pressed={config.zile.includes(z)} onClick={() => schimba({ zile: comuta(config.zile, z) })}>{eticheta}</button>
            ))}
          </div>
          {toateEditiile.length > 0 && (
            <div className={styles.grupChips} role="group" aria-label="Edițiile">
              <span className={styles.etichetaGrup}>Ediții</span>
              {toateEditiile.map((e) => (
                <button key={e} type="button" className={`${sharedSala['admin-sala-filtru']}${config.editii.includes(e) ? ' activ' : ''}`}
                  aria-pressed={config.editii.includes(e)} onClick={() => schimba({ editii: comuta(config.editii, e) })}>{e}</button>
              ))}
            </div>
          )}
        </div>
        <div className={styles.rand}>
          <p className={styles.rezumatFiltre} aria-live="polite">
            {descriere}{config.editii.length ? ` · edițiile ${[...config.editii].sort((a, b) => a - b).join(', ')}` : ''}
          </p>
          <div className={adminStyles['admin-table-actions']}>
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
            {SECTIUNI.map(([s, eticheta]) => (
              <label key={s} className={styles.bifa}>
                <input type="checkbox" checked={vede(s)} onChange={() => schimba({ sectiuni: comuta(config.sectiuni, s) })} />
                {eticheta}
              </label>
            ))}
            <label className={styles.camp}>
              <span>Câte rânduri în liste</span>
              <select value={config.top} onChange={(e) => schimba({ top: Number(e.target.value) })}>
                {[5, 10, 20].map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
            </label>
            <button type="button" className={adminRoot['admin-btn-ghost']} onClick={() => schimba({ ...IMPLICIT })}>
              Înapoi la setările implicite
            </button>
          </fieldset>
        )}
      </section>

      {grup.antrenamente === 0 && (
        <p className={adminStyles['admin-config-hint']} role="status">Niciun antrenament ținut în filtrul ales.</p>
      )}

      {vede('cifre') && (
        <section aria-labelledby="stat-total">
          <h3 id="stat-total" className={styles.titlu}>În filtrul ales</h3>
          <dl className={styles.cifre}>
            <div className={styles.cifra}>
              <dt>antrenamente în parc</dt>
              <dd>{grup.antrenamente}</dd>
              <span className={styles.sub}>{grup.prima ? 'din ' + dataScurtaAn(grup.prima) : '—'}</span>
            </div>
            <div className={styles.cifra}>
              <dt>oameni diferiți la antrenamente</dt>
              <dd>{grup.oameni}</dd>
              <span className={styles.sub}>{grup.prezente} prezențe · {virgula(grup.medie)} în medie</span>
            </div>
            <div className={styles.cifra}>
              <dt>cel mai plin antrenament</dt>
              <dd>{record?.oameni ?? 0}</dd>
              <span className={styles.sub}>{record ? dataScurtaAn(record.data) : '—'}</span>
            </div>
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
            <div className={styles.cifra}>
              <dt>cea mai bună {unitate}</dt>
              <dd>{grup.ceaMaiBuna ? virgula(grup.ceaMaiBuna.medie) : '—'}</dd>
              <span className={styles.sub}>{grup.ceaMaiBuna ? `oameni în medie, ${grup.ceaMaiBuna.eticheta}` : ''}</span>
            </div>
          </dl>
          <p className={adminStyles['admin-config-hint']}>
            Grupul din parc: cine a apăsat „Vin” sau a fost bifat de un organizator (din admin sau cu /prezenta în Telegram),
            la antrenamentele ținute.{config.organizatori ? '' : ' Organizatorii nu intră în cifre.'}
          </p>
        </section>
      )}

      {vede('grafic') && grup.perioade.length > 0 && (
        <section className={adminStyles['admin-config-grup']} aria-labelledby="stat-perioade">
          <div className={styles.antet}>
            <h3 id="stat-perioade">{config.grupare === 'luna' ? 'Lună de lună' : 'Săptămână de săptămână'}, în parc</h3>
            <div className={styles.rand}>
              <label className={styles.camp}>
                <span>Arată</span>
                <select value={config.masura} onChange={(e) => setConfig((c) => ({ ...c, masura: e.target.value as Masura }))}>
                  {MASURI.map(([m, eticheta]) => <option key={m} value={m}>{eticheta}</option>)}
                </select>
              </label>
              <div className={adminStyles['admin-cs-comutator']} role="group" aria-label="Grupează">
                {([['luna', 'Pe luni'], ['saptamana', 'Pe săptămâni']] as const).map(([g, eticheta]) => (
                  <button key={g} type="button" className={`${sharedSala['admin-sala-filtru']}${config.grupare === g ? ' activ' : ''}`}
                    aria-pressed={config.grupare === g} onClick={() => schimba({ grupare: g })}>{eticheta}</button>
                ))}
              </div>
            </div>
          </div>
          <Grafic perioade={grup.perioade} masura={config.masura} cea={grup.ceaMaiBuna?.cheie ?? null} aleasa={aleasa} onAlege={setAleasa} />
          {perioadaAleasa ? (
            <div className={styles.detalii} aria-live="polite">
              <div className={styles.antet}>
                <h4>{perioadaAleasa.eticheta}: {perioadaAleasa.antrenamente} antrenamente, {perioadaAleasa.oameni} oameni diferiți, {perioadaAleasa.noi} noi</h4>
                <button type="button" className={adminRoot['admin-btn-ghost']} onClick={() => setAleasa(null)}>Închide</button>
              </div>
              <ol className={styles.lista}>
                {perioadaAleasa.sesiuni.map((s) => (
                  <li key={s.id}><span>{dataScurtaAn(s.data)}</span><strong>{s.oameni}</strong></li>
                ))}
              </ol>
            </div>
          ) : (
            <p className={adminStyles['admin-config-hint']}>Apasă pe o bară ca să vezi antrenamentele din {unitate === 'lună' ? 'luna' : 'săptămâna'} aceea.</p>
          )}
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
          <p className={adminStyles['admin-config-hint']}>
            „Noi” au venit prima dată atunci. „N-au mai venit”: ultima lor venire a fost atunci. Ambele se judecă pe tot istoricul, nu doar pe filtru.
          </p>
          <div className={adminStyles['admin-table-actions']}>
            <button type="button" className={adminRoot['admin-btn-ghost']} onClick={() => descarca(`run-lift-grup-pe-${config.grupare === 'luna' ? 'luni' : 'saptamani'}.csv`, [
              [config.grupare === 'luna' ? 'Luna' : 'Săptămâna (luni)', 'Antrenamente', 'Prezențe', 'Media', 'Oameni diferiți', 'Noi', 'N-au mai venit'],
              ...grup.perioade.map((l) => [l.cheie, String(l.antrenamente), String(l.prezente), virgula(l.medie), String(l.oameni), String(l.noi), String(l.pierduti)]),
            ])}>Export CSV</button>
          </div>
        </section>
      )}

      {(vede('top') || vede('zile') || vede('retentie')) && grup.antrenamente > 0 && (
        <div className={styles.doua}>
          {vede('top') && (
            <section className={adminStyles['admin-config-grup']} aria-labelledby="stat-top">
              <h3 id="stat-top">Cele mai pline antrenamente</h3>
              <ol className={styles.lista}>
                {grup.topAntrenamente.slice(0, config.top).map((a) => (
                  <li key={a.id}><span>{dataScurtaAn(a.data)}</span><strong>{a.oameni}</strong></li>
                ))}
              </ol>
            </section>
          )}
          {(vede('zile') || vede('retentie')) && (
            <section className={adminStyles['admin-config-grup']} aria-label="Zile și retenție">
              {vede('zile') && (
                <>
                  <h3>Pe zile</h3>
                  <ol className={styles.lista}>
                    {grup.zile.map((z) => (
                      <li key={z.zi}><span>{z.zi} · {z.antrenamente} antrenamente</span><strong>{virgula(z.medie)}</strong></li>
                    ))}
                  </ol>
                  <p className={adminStyles['admin-config-hint']}>Media oamenilor la un antrenament din ziua aceea.</p>
                </>
              )}
              {vede('retentie') && grup.retentie && (
                <>
                  <h3 className={vede('zile') ? styles.titluMic : undefined}>Cine rămâne</h3>
                  <p className={styles.text}>
                    Dintre cei <strong>{grup.retentie.noi}</strong> care au început acum peste o lună,{' '}
                    <strong>{grup.retentie.revenitDupaO_luna}</strong> au mai venit în prima lună, iar{' '}
                    <strong>{grup.retentie.activi}</strong> au venit și în ultimele 30 de zile.
                  </p>
                </>
              )}
            </section>
          )}
        </div>
      )}

      {vede('loiali') && grup.loiali.length > 0 && (
        <section className={adminStyles['admin-config-grup']} aria-labelledby="stat-loiali">
          <h3 id="stat-loiali">Cei mai constanți în parc</h3>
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
          <p className={adminStyles['admin-config-hint']}>Seria: săptămâni la rând cu cel puțin un antrenament, în filtrul ales. O săptămână fără niciun antrenament ținut nu o rupe.</p>
          <div className={adminStyles['admin-table-actions']}>
            <button type="button" className={adminRoot['admin-btn-ghost']} onClick={() => descarca('run-lift-membri-constanti.csv', [
              ['Nume', 'Antrenamente', 'Cea mai lungă serie (săptămâni)', 'Prima dată', 'Ultima dată'],
              ...grup.loiali.map((m) => [m.nume, String(m.prezente), String(m.serie), m.prima, m.ultima]),
            ])}>Export CSV (toți)</button>
          </div>
        </section>
      )}

      {(vede('editii') || vede('fideli')) && (
        <section className={adminStyles['admin-config-grup']} aria-labelledby="stat-editii">
          <h3 id="stat-editii">Evenimentele, ediție cu ediție</h3>
          {!ev ? (
            <p className={adminStyles['admin-config-hint']} role="status">
              {evenimente.eroare ? 'Nu s-au putut încărca edițiile.' : 'Se încarcă edițiile…'}
            </p>
          ) : (
            <>
              {vede('editii') && (
                <>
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
                  {fataCheckIn && (
                    <p className={adminStyles['admin-config-hint']}>
                      „Au venit” rămâne gol până când bifați prezența la check-in (Evenimente → Participanți). Fără ea știm doar cine s-a înscris.
                    </p>
                  )}
                </>
              )}
              {vede('fideli') && ev.fideli.length > 0 && (
                <>
                  <h3 className={styles.titluMic}>Cei mai fideli</h3>
                  <ol className={styles.lista}>
                    {ev.fideli.slice(0, config.top).map((p) => (
                      <li key={p.nume + p.editii}><span>{p.nume}</span><strong>{p.editii} ediții</strong></li>
                    ))}
                  </ol>
                  <p className={adminStyles['admin-config-hint']}>Aceeași persoană = același email, la oricare ediție.</p>
                </>
              )}
              <div className={adminStyles['admin-table-actions']}>
                <button type="button" className={adminRoot['admin-btn-ghost']} onClick={() => descarca('run-lift-editii.csv', [
                  ['Ediția', 'Înscriși', 'Au venit', 'Noi', 'Reveniți'],
                  ...ev.editii.map((e) => [String(e.editie), String(e.inscrisi), e.prezenti == null ? '' : String(e.prezenti), String(e.noi), String(e.revenire)]),
                ])}>Export CSV</button>
              </div>
            </>
          )}
        </section>
      )}
    </div>
  );
};
