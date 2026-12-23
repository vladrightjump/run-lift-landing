import shared1 from '../EvenimenteStyles.module.css';
import adminStyles from '../../../components/AdminStyles.module.css';
import styles from './Livrare.module.css';
import { useMemo } from 'react';
import type { AdminEmailLogEntry, AdminRegistration } from '../api';
import { acoperire, COMUNICARI_EDITIE, type StareCelula } from '../deliveryLog';

/** Cum se citește o celulă din fișă. `lipsa` e o stare, nu o absență. */
const CELULA: Record<StareCelula, { semn: string; titlu: string }> = {
  trimis: { semn: '✓', titlu: 'trimis' },
  esuat: { semn: '✕', titlu: 'eșuat' },
  lipsa: { semn: '–', titlu: 'nu s-a încercat niciodată' },
};

/**
 * Fișa de acoperire: participanții ediției × comunicările datorate.
 * Rămâne alături de „fără niciun email": aceea e cazul tot-sau-nimic, pe care
 * matricea nu-l scoate în evidență.
 */
export const FisaAcoperire = ({ participanti, intrari }: { participanti: AdminRegistration[]; intrari: AdminEmailLogEntry[] }) => {
  const randuriAcoperire = useMemo(() => acoperire(participanti, intrari), [participanti, intrari]);
  return (
    <section className={styles['admin-acoperire']} data-css="admin-acoperire">
      <div className={adminStyles['admin-table-head']} data-css="admin-table-head">
        <h3>Fișa de acoperire</h3>
        <p className={styles['admin-hint']} data-css="admin-hint">
          Cine n-a primit ce. Rândurile sunt participanții ediției, coloanele sunt comunicările
          pe care ediția le datorează. Un email reușit de un tip nu mai poate ascunde un eșec de
          alt tip.
        </p>
      </div>
      <div className={adminStyles['admin-table-wrap']} data-css="admin-table-wrap">
        <div className={`${adminStyles['admin-table']} ` + styles['admin-acoperire-table']} data-css="admin-table admin-acoperire-table">
          <div className={`${adminStyles['admin-row']} ` + shared1['admin-row-head']} data-css="admin-row admin-row-head">
            <span>Persoană</span>
            {COMUNICARI_EDITIE.map((c) => (
              <span key={c.cheie}>{c.eticheta}</span>
            ))}
          </div>
          {randuriAcoperire.length === 0 && (
            <div className={shared1['admin-empty']} data-css="admin-empty">Nu sunt participanți pe ediția asta.</div>
          )}
          {randuriAcoperire.map(({ participant, celule }) => (
            <div key={participant.id} className={adminStyles['admin-row']} data-css="admin-row">
              <span className={adminStyles['admin-cell-name']} data-css="admin-cell-name">{participant.nume}</span>
              {COMUNICARI_EDITIE.map((c) => {
                const stare = celule[c.cheie] ?? 'lipsa';
                return (
                  <span
                    key={c.cheie}
                    className={`${styles['admin-celula']} ${stare}`} data-css={`admin-celula ${stare}`}
                    title={`${c.eticheta}: ${CELULA[stare].titlu}`}
                  >
                    {CELULA[stare].semn}
                  </span>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};
