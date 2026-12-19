import adminStyles from '../../components/AdminStyles.module.css';
import adminRoot from '../../components/RadacinaAdmin.module.css';
import sharedSala from '../antrenamente/SalaStyles.module.css';
import styles from './EcranStatistici.module.css';
import { useEffect, useMemo, useState, type KeyboardEvent } from 'react';
import { useSala } from '../antrenamente/useSala';
import { useAdminResource } from '../../data/useAdminResource';
import { listEditions, listRegistrations, type AdminRegistration } from '../evenimente/api';
import { statisticiEvenimente, statisticiGrup } from './calcul';
import {
  IMPLICIT, SECTIUNI, incarcaConfigurare, salveazaConfigurare, type Configurare, type Fila, type Sectiune,
} from './configurare';
import { FilaEvenimente } from './FilaEvenimente';
import { FilaParc } from './FilaParc';
import { FilaRezumat } from './FilaRezumat';
import { comuta } from './parti';

/** Toate edițiile, cu înscrișii lor: o cerere pentru listă, apoi câte una pe ediție. */
const incarcaToateEditiile = async (token: string, signal: AbortSignal): Promise<AdminRegistration[]> => {
  const editii = await listEditions(token, signal);
  const liste = await Promise.all(editii.map((e) => listRegistrations(token, e.editie, signal)));
  return liste.flat();
};

const FILE: [Fila, string][] = [
  ['rezumat', 'Rezumat'],
  ['parc', 'Grupul din parc'],
  ['evenimente', 'Evenimente'],
];

/** Ce secțiuni de personalizare țin de fiecare filă. */
const SECTIUNI_PE_FILA: Record<Fila, Sectiune[]> = {
  rezumat: [],
  parc: ['cifre', 'grafic', 'top', 'zile', 'retentie', 'loiali'],
  evenimente: ['cifre', 'editii', 'fideli'],
};

export const EcranStatistici = () => {
  const { date, eroare } = useSala();
  const evenimente = useAdminResource(incarcaToateEditiile, null, { queryKey: ['statistici', 'editii'] });
  const [config, setConfig] = useState<Configurare>(incarcaConfigurare);
  const [personalizare, setPersonalizare] = useState(false);

  useEffect(() => salveazaConfigurare(config), [config]);
  const schimba = (parte: Partial<Configurare>) => setConfig((c) => ({ ...c, ...parte }));
  const vede = (s: Sectiune) => config.sectiuni.includes(s);

  const tot = useMemo(
    () => (date ? statisticiGrup(date.antrenamente, date.raspunsuri, date.membri, date.azi) : null),
    [date]
  );
  const evTot = useMemo(() => (evenimente.date ? statisticiEvenimente(evenimente.date) : null), [evenimente.date]);

  if (!date || !tot) {
    return (
      <p className={adminStyles['admin-config-hint']} role="status">
        {eroare ? 'Nu s-au putut încărca statisticile. Reîncearcă peste câteva secunde.' : 'Se încarcă…'}
      </p>
    );
  }

  const deschide = (fila: Fila) => {
    schimba({ fila });
    setPersonalizare(false);
  };
  const sageti = (e: KeyboardEvent<HTMLButtonElement>) => {
    const i = FILE.findIndex(([f]) => f === config.fila);
    const urm = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : null;
    if (urm === null) return;
    e.preventDefault();
    const [fila] = FILE[(urm + FILE.length) % FILE.length];
    deschide(fila);
    document.getElementById(`stat-fila-${fila}`)?.focus();
  };
  const dePersonalizat = SECTIUNI.filter(([s]) => SECTIUNI_PE_FILA[config.fila].includes(s));

  return (
    <div className={sharedSala['admin-sala'] + ' ' + styles.ecran}>
      <div className={styles.bara}>
        <div className={styles.file} role="tablist" aria-label="Secțiunile statisticilor">
          {FILE.map(([f, eticheta]) => (
            <button key={f} id={`stat-fila-${f}`} type="button" role="tab" aria-selected={config.fila === f}
              aria-controls="stat-panou" tabIndex={config.fila === f ? 0 : -1}
              onClick={() => deschide(f)} onKeyDown={sageti}>{eticheta}</button>
          ))}
        </div>
        {dePersonalizat.length > 0 && (
          <button type="button" className={adminRoot['admin-btn-ghost']} data-css="admin-btn-ghost" aria-expanded={personalizare}
            onClick={() => setPersonalizare((v) => !v)}>Personalizează</button>
        )}
      </div>

      {personalizare && dePersonalizat.length > 0 && (
        <fieldset className={styles.personalizare}>
          <legend>Ce arată secțiunea</legend>
          <div className={styles.bife}>
            {dePersonalizat.map(([s, eticheta]) => (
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
            <button type="button" className={adminRoot['admin-btn-ghost']} data-css="admin-btn-ghost" onClick={() => setConfig({ ...IMPLICIT, fila: config.fila })}>
              Înapoi la setările implicite
            </button>
          </div>
        </fieldset>
      )}

      <div id="stat-panou" role="tabpanel" aria-labelledby={`stat-fila-${config.fila}`} className={styles.panou}>
        {config.fila === 'rezumat' && (
          <FilaRezumat grup={tot} ev={evTot} eroareEv={Boolean(evenimente.eroare)} onDeschide={deschide} />
        )}
        {config.fila === 'parc' && <FilaParc date={date} config={config} schimba={schimba} vede={vede} />}
        {config.fila === 'evenimente' && (
          <FilaEvenimente inscrisi={evenimente.date} eroare={Boolean(evenimente.eroare)} config={config} schimba={schimba} vede={vede} />
        )}
      </div>
    </div>
  );
};
