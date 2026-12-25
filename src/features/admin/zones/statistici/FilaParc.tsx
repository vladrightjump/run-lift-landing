import styles from './EcranStatistici.module.css';
import { Icon } from '../../../../shared/ui/Icon';
import { useMemo, useState } from 'react';
import type { SalaDate } from '../antrenamente/api';
import { dataScurtaAn, statisticiGrup } from './calcul';
import { MASURI, PERIOADE, ZILE_FILTRU, filtreActive, filtruGrup, interval, type Configurare, type Masura, type Sectiune } from './configurare';
import { Clasament, GraficPerioade, Tendinta, virgula } from './Grafice';
import { Antet, Cifra, comuta, descarca } from './parti';
import { Button } from '../../../../shared/ui/Button';
import { Card } from '../../../../shared/ui/Card';
import { CampTimp } from '../../../../shared/ui/CampTimp';
import { Segmente } from '../../../../shared/ui/Segmente';

const UNITATE: Record<Masura, string> = {
  medie: 'oameni în medie',
  oameni: 'oameni diferiți',
  prezente: 'prezențe',
  antrenamente: 'antrenamente',
  noi: 'oameni noi',
};

/** Pe telefon filtrele pornesc strânse, ca cifrele să se vadă fără derulare. */
const filtreDeschiseLaStart = () =>
  typeof window === 'undefined' || typeof window.matchMedia !== 'function' || !window.matchMedia('(max-width: 760px)').matches;

/** Grupul din parc, în filtrul ales: filtre, cifre, graficul pe perioade, clasamente și cei constanți. */
export const FilaParc = ({ date, config, schimba, vede }: {
  date: SalaDate;
  config: Configurare;
  schimba: (parte: Partial<Configurare>) => void;
  vede: (s: Sectiune) => boolean;
}) => {
  const [aleasa, setAleasa] = useState<string | null>(null);
  const [filtreDeschise, setFiltreDeschise] = useState(filtreDeschiseLaStart);
  const actualizeaza = (parte: Partial<Configurare>) => {
    schimba(parte);
    setAleasa(null);
  };
  const grup = useMemo(
    () => statisticiGrup(date.antrenamente, date.raspunsuri, date.membri, date.azi, filtruGrup(config, date.azi), config.grupare),
    [date, config]
  );

  const active = filtreActive(config);
  const { de, pana } = interval(config, date.azi);
  const descriere = [
    PERIOADE.find(([p]) => p === config.perioada)![1].replace('…', ''),
    config.perioada === 'alta' ? `${de ? dataScurtaAn(de) : 'început'} – ${pana ? dataScurtaAn(pana) : 'azi'}` : null,
    config.zile.length ? ZILE_FILTRU.filter(([z]) => config.zile.includes(z)).map(([, e]) => e).join(', ') : 'toate zilele',
    config.membri === 'activi' ? 'doar membrii activi' : null,
    config.organizatori ? 'cu organizatorii' : null,
  ].filter(Boolean).join(' · ');
  const unitate = config.grupare === 'luna' ? 'lună' : 'săptămână';
  const record = grup.topAntrenamente[0];
  const perioadaAleasa = grup.perioade.find((p) => p.cheie === aleasa) ?? null;
  const cuDate = grup.perioade.filter((p) => p.antrenamente > 0);
  const csvPerioade = () => descarca(`run-lift-grup-pe-${config.grupare === 'luna' ? 'luni' : 'saptamani'}.csv`, [
    [config.grupare === 'luna' ? 'Luna' : 'Săptămâna (luni)', 'Antrenamente', 'Prezențe', 'Media', 'Oameni diferiți', 'Noi', 'N-au mai venit'],
    ...grup.perioade.map((l) => [l.cheie, String(l.antrenamente), String(l.prezente), virgula(l.medie), String(l.oameni), String(l.noi), String(l.pierduti)]),
  ]);

  return (
    <>
      <details className={styles.filtre} open={filtreDeschise} onToggle={(e) => setFiltreDeschise(e.currentTarget.open)}>
        <summary className={styles.rezumat}>
          <span className={styles.rezumatTitlu}>Filtre{active ? <span className={styles.numar}>{active}</span> : null}</span>
          <span className={styles.rezumatFiltre} aria-live="polite">{descriere}</span>
        </summary>
        <div className={styles.corpFiltre}>
          <div className={styles.rand}>
            <label className={styles.camp}>
              <span>Perioada</span>
              <select value={config.perioada} onChange={(e) => actualizeaza({ perioada: e.target.value as Configurare['perioada'] })}>
                {PERIOADE.map(([p, eticheta]) => <option key={p} value={p}>{eticheta}</option>)}
              </select>
            </label>
            {config.perioada === 'alta' && (
              <>
                <label className={styles.camp}>
                  <span>De la</span>
                  <CampTimp type="date" value={config.de} max={config.pana || date.azi} onChange={(e) => actualizeaza({ de: e.target.value })} />
                </label>
                <label className={styles.camp}>
                  <span>Până la</span>
                  <CampTimp type="date" value={config.pana} min={config.de || undefined} max={date.azi} onChange={(e) => actualizeaza({ pana: e.target.value })} />
                </label>
              </>
            )}
            <label className={styles.camp}>
              <span>Membri</span>
              <select value={config.membri} onChange={(e) => actualizeaza({ membri: e.target.value === 'activi' ? 'activi' : 'toti' })}>
                <option value="toti">Toți, și cei plecați</option>
                <option value="activi">Doar membrii activi acum</option>
              </select>
            </label>
            <div className={styles.camp}>
              <span>Zile</span>
              <Segmente multe eticheta="Zilele antrenamentelor">
                {ZILE_FILTRU.map(([z, eticheta]) => (
                  <button key={z} type="button" aria-pressed={config.zile.includes(z)}
                    onClick={() => actualizeaza({ zile: comuta(config.zile, z) })}>{eticheta}</button>
                ))}
              </Segmente>
            </div>
          </div>
          <div className={styles.randJos}>
            <label className={styles.bifa}>
              <input type="checkbox" checked={config.organizatori} onChange={(e) => actualizeaza({ organizatori: e.target.checked })} />
              Include organizatorii
            </label>
            <Button compact variant="ghost" data-css="admin-btn-ghost" disabled={active === 0}
              onClick={() => actualizeaza({ perioada: 'tot', de: '', pana: '', zile: [], membri: 'toti', organizatori: false })}>
              Resetează filtrele{active ? ` (${active})` : ''}
            </Button>
          </div>
        </div>
      </details>

      {grup.antrenamente === 0 && (
        <p className={styles.gol} role="status">Niciun antrenament ținut în filtrul ales. Lărgește perioada sau scoate un filtru.</p>
      )}

      {vede('cifre') && (
        <section aria-labelledby="stat-parc-cifre" className={styles.grupCifre}>
          <h3 id="stat-parc-cifre" className={styles.eticheta}>În filtrul ales</h3>
          <dl className={styles.cifre} data-coloane="5">
            <Cifra eticheta="antrenamente în parc" valoare={grup.antrenamente}>
              <span className={styles.sub}>{grup.prima ? 'din ' + dataScurtaAn(grup.prima) : '—'}</span>
            </Cifra>
            <Cifra eticheta="oameni diferiți la antrenamente" valoare={grup.oameni}>
              <span className={styles.sub}>{grup.prezente} prezențe în total</span>
            </Cifra>
            <Cifra eticheta="oameni la un antrenament, în medie" valoare={virgula(grup.medie)}>
              <Tendinta valori={cuDate.map((p) => p.medie)} eticheta={`Media pe ${unitate === 'lună' ? 'luni' : 'săptămâni'}`} />
            </Cifra>
            <Cifra eticheta="cel mai plin antrenament" valoare={record?.oameni ?? 0} record>
              <span className={styles.sub}>{record ? dataScurtaAn(record.data) : '—'}</span>
            </Cifra>
            <Cifra eticheta={`cea mai bună ${unitate}`} valoare={grup.ceaMaiBuna ? virgula(grup.ceaMaiBuna.medie) : '—'}>
              <span className={styles.sub}>{grup.ceaMaiBuna ? `oameni în medie, ${grup.ceaMaiBuna.eticheta}` : ''}</span>
            </Cifra>
          </dl>
          <p className={styles.nota}>
            Numărăm cine a apăsat „Vin” sau a fost bifat de un organizator, la antrenamentele ținute.
            {config.organizatori ? '' : ' Organizatorii nu intră în cifre.'}
          </p>
        </section>
      )}

      {vede('grafic') && grup.perioade.length > 0 && (
        <Card as="section" className={styles.card} aria-labelledby="stat-perioade">
          <Antet id="stat-perioade" titlu={`${config.grupare === 'luna' ? 'Lună de lună' : 'Săptămână de săptămână'}, în parc`}
            sub={`Apasă pe o coloană ca să vezi antrenamentele din ${unitate === 'lună' ? 'luna' : 'săptămâna'} aceea.`}>
            <label className={styles.campInline}>
              <span>Arată</span>
              <select value={config.masura} onChange={(e) => schimba({ masura: e.target.value as Masura })}>
                {MASURI.map(([m, eticheta]) => <option key={m} value={m}>{eticheta}</option>)}
              </select>
            </label>
            <Segmente eticheta="Grupează">
              {([['luna', 'Pe luni'], ['saptamana', 'Pe săptămâni']] as const).map(([g, eticheta]) => (
                <button key={g} type="button" aria-pressed={config.grupare === g} onClick={() => actualizeaza({ grupare: g })}>{eticheta}</button>
              ))}
            </Segmente>
          </Antet>
          <GraficPerioade perioade={grup.perioade} masura={config.masura} numeMasura={MASURI.find(([m]) => m === config.masura)![1]}
            unitate={UNITATE[config.masura]} cea={grup.ceaMaiBuna?.cheie ?? null} aleasa={aleasa} onAlege={setAleasa} />
          {perioadaAleasa && (
            <div className={styles.detalii} aria-live="polite">
              <div className={styles.antetDetalii}>
                <h4>{perioadaAleasa.eticheta}: {perioadaAleasa.antrenamente} antrenamente, {perioadaAleasa.oameni} oameni diferiți, {perioadaAleasa.noi} noi</h4>
                <Button compact variant="ghost" data-css="admin-btn-ghost" onClick={() => setAleasa(null)}><Icon nume="x" marime={18} />Închide</Button>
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
            <Button compact variant="ghost" data-css="admin-btn-ghost" onClick={csvPerioade}><Icon nume="descarca" marime={18} />Export CSV</Button>
          </div>
        </Card>
      )}

      {(vede('top') || vede('zile') || vede('retentie')) && grup.antrenamente > 0 && (
        <div className={styles.doua}>
          {vede('top') && (
            <Card as="section" className={styles.card} aria-labelledby="stat-top">
              <Antet id="stat-top" titlu="Cele mai pline antrenamente" sub="Câți oameni au venit." />
              <Clasament eticheta="Cele mai pline antrenamente"
                randuri={grup.topAntrenamente.slice(0, config.top).map((a) => ({ cheie: a.id, nume: dataScurtaAn(a.data), valoare: a.oameni }))} />
            </Card>
          )}
          {(vede('zile') || vede('retentie')) && (
            <Card as="section" className={styles.card} aria-label="Zile și retenție">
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
            </Card>
          )}
        </div>
      )}

      {vede('loiali') && grup.loiali.length > 0 && (
        <Card as="section" className={styles.card} aria-labelledby="stat-loiali">
          <Antet id="stat-loiali" titlu="Cei mai constanți în parc"
            sub="Seria: săptămâni la rând cu cel puțin un antrenament. O săptămână fără antrenament ținut nu o rupe.">
            <Button compact variant="ghost" data-css="admin-btn-ghost" onClick={() => descarca('run-lift-membri-constanti.csv', [
              ['Nume', 'Antrenamente', 'Cea mai lungă serie (săptămâni)', 'Prima dată', 'Ultima dată'],
              ...grup.loiali.map((m) => [m.nume, String(m.prezente), String(m.serie), m.prima, m.ultima]),
            ])}><Icon nume="descarca" marime={18} />Export CSV (toți)</Button>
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
        </Card>
      )}
    </>
  );
};
