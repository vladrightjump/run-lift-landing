import adminStyles from '../../../components/AdminStyles.module.css';
import styles from '../AdminAntrenamentTab.module.css';
import type { Ref } from 'react';
import { Button } from '../../../../../shared/ui/Button';
import { MeniuActiuni } from '../../../../../shared/ui/MeniuActiuni';
import type { ProgramSaptamanal } from './useProgramSaptamanal';

type Props = {
  ref: Ref<HTMLFieldSetElement>;
  date: ProgramSaptamanal;
};

/** Lista programului: ordinea, vizibilitatea, ștergerea și săptămâna nouă. */
export const BibliotecaSaptamani = ({ ref, date }: Props) => {
  const {
    resource, randuri, program, urmatorul, ultimaSaptamana, curenta, deschis, ocupat,
    cereDeschiderea, muta, comutaVizibilitatea, setDeSters,
  } = date;

  return (
    <fieldset ref={ref} tabIndex={-1} className={styles.biblioteca} disabled={ocupat}>
      <legend>Săptămâni</legend>
      {randuri !== null && (
        <div className={styles['rezumat-biblioteca']}>
          <span>{program.length} {program.length === 1 ? 'săptămână' : 'săptămâni'}</span>
          <p>Pe site acum <strong>{curenta ? `Săptămâna ${curenta.numar}` : 'nimic'}</strong></p>
        </div>
      )}

      {randuri === null && (resource.eroare ? (
        <div className={styles['lista-stare']}>
          <p role="alert" className={adminStyles['admin-config-hint']} data-css="admin-config-hint">Nu am putut încărca programul.</p>
          <Button compact variant="ghost" data-css="admin-btn-ghost" onClick={() => void resource.reincarca()}>Reîncearcă</Button>
        </div>
      ) : (
        <p role="status" className={adminStyles['admin-config-hint']} data-css="admin-config-hint">Se încarcă programul…</p>
      ))}
      {randuri !== null && program.length === 0 && (
        <p className={adminStyles['admin-config-hint']} data-css="admin-config-hint">Programul e gol. Compune prima săptămână în editor.</p>
      )}

      {program.length > 0 && (
        <ol className={styles['lista-program']} aria-label="Săptămânile din program">
          {program.map((s, i) => (
            <li key={s.id} data-selectata={deschis.fel === 'existenta' && deschis.id === s.id || undefined}>
              <span className={styles['numar-saptamana']} aria-hidden="true">{String(s.numar).padStart(2, '0')}</span>
              <div className={styles['info-saptamana']}>
                <button
                  type="button"
                  className={`${adminStyles['admin-layout-nume']} ${adminStyles['admin-btn-link']} ${styles['alege-saptamana']}`}
                  data-css="admin-layout-nume admin-btn-link"
                  onClick={() => cereDeschiderea({ fel: 'existenta', id: s.id })}
                  aria-current={deschis.fel === 'existenta' && deschis.id === s.id ? 'true' : undefined}
                >
                  {s.titlu || '(fără titlu)'}
                </button>
                <span className={styles['stare-saptamana']} data-vizibila={s.vizibil || undefined}>
                  {s.id === curenta?.id ? 'Curentă pe site' : s.vizibil ? 'Vizibilă' : 'Ascunsă'}
                </span>
              </div>
              <MeniuActiuni eticheta={`Acțiuni săptămâna ${s.numar}`} elemente={[
                { eticheta: `Mută săptămâna ${s.numar} mai sus`, icon: 'sus', dezactivat: i === 0, onAlege: () => void muta(s, -1) },
                { eticheta: `Mută săptămâna ${s.numar} mai jos`, icon: 'jos', dezactivat: i === program.length - 1, onAlege: () => void muta(s, 1) },
                { eticheta: `${s.vizibil ? 'Ascunde' : 'Arată'} săptămâna ${s.numar}`, onAlege: () => void comutaVizibilitatea(s) },
                { eticheta: `Șterge săptămâna ${s.numar}`, icon: 'sterge', distructiv: true, separatInainte: true, onAlege: () => setDeSters(s) },
              ]} />
            </li>
          ))}
        </ol>
      )}

      <div className={styles['actiuni-biblioteca']}>
        <Button compact variant="ghost" data-css="admin-btn-ghost"
          onClick={() => cereDeschiderea({ fel: 'noua' })}
          disabled={randuri === null || deschis.fel === 'noua'}
        >
          + Săptămâna {urmatorul}
        </Button>
        {ultimaSaptamana && (
          <Button compact variant="ghost"
            data-css="admin-btn-ghost"
            onClick={() => cereDeschiderea({ fel: 'copie', sursa: ultimaSaptamana })}
          >
            Copiază Săptămâna {ultimaSaptamana.numar}
          </Button>
        )}
      </div>
    </fieldset>
  );
};
