import shared1 from '../EvenimenteStyles.module.css';
import adminStyles from '../../../components/AdminStyles.module.css';
import styles from './Livrare.module.css';
import { ziLunaOra } from '../../../../../shared/lib/formatare';
import { Button } from '../../../../../shared/ui/Button';
import type { AdminEmailLogEntry } from '../api';
import { motivEsec as motiv, motivNerejucabil } from '../deliveryLog';
import { MOD_LABELS } from './etichete';

type Props = {
  /** Rândurile de pe ecran, deja filtrate. */
  randuri: AdminEmailLogEntry[];
  /** Ce scrie în locul lor, când nu e niciunul de arătat. */
  gol: string | null;
  /** Rândul deschis, cu motivul și textul lui. */
  deschis: string | null;
  onDeschide: (id: string | null) => void;
  readOnly: boolean;
  /** Rândul care se rejoacă acum. */
  rejucatId: string | null;
  onRejoaca: (e: AdminEmailLogEntry) => void;
};

/** Jurnalul: un rând pe trimitere, cu motivul eșecului și textul trimis la deschidere. */
export const JurnalLivrare = ({ randuri, gol, deschis, onDeschide, readOnly, rejucatId, onRejoaca }: Props) => (
  <div className={adminStyles['admin-table-wrap']} data-css="admin-table-wrap">
    <div className={`${adminStyles['admin-table']} ` + styles['admin-livrare']} data-css="admin-table admin-livrare">
      <div className={`${adminStyles['admin-row']} ` + shared1['admin-row-head']} data-css="admin-row admin-row-head">
        <span>Când</span>
        <span>Destinatar</span>
        <span>Tip</span>
        <span>Subiect</span>
        <span className="right">Status</span>
      </div>
      {randuri.map((e) => (
        <div
          key={e.id}
          className={`${adminStyles['admin-row']} ${styles['admin-livrare-row']}${e.status === 'esuat' ? ' esuat' : ''}${
            deschis === e.id ? ' deschis' : ''
          }`} data-css={`admin-row admin-livrare-row${e.status === 'esuat' ? ' esuat' : ''}${
            deschis === e.id ? ' deschis' : ''
          }`}
        >
          <button
            type="button"
            className={styles['admin-livrare-main']} data-css="admin-livrare-main"
            onClick={() => onDeschide(deschis === e.id ? null : e.id)}
            title={e.status === 'esuat' ? 'Vezi motivul eșecului' : 'Vezi textul trimis'}
          >
            <span className={adminStyles['admin-cell-date']} data-css="admin-cell-date">{ziLunaOra(e.created_at)}</span>
            <span className={adminStyles['admin-cell-name']} data-css="admin-cell-name">
              {e.nume || e.email}
              {e.nume && <span className={styles['admin-livrare-email']} data-css="admin-livrare-email">{e.email}</span>}
            </span>
            <span className={adminStyles['admin-cell-date']} data-css="admin-cell-date">{MOD_LABELS[e.mod] ?? e.mod}</span>
            <span className={styles['admin-cell-subject'] + ' ellipsis'} data-css="admin-cell-subject ellipsis">{e.subiect}</span>
            <span className="right">
              <span className={`${shared1['admin-mail-badge']} ${e.status}`} data-css={`admin-mail-badge ${e.status}`}>
                {e.status === 'trimis' ? '✓ trimis' : '✕ nelivrat'}
              </span>
            </span>
          </button>
          {deschis === e.id && (
            <div className={styles['admin-livrare-detaliu']} data-css="admin-livrare-detaliu">
              {e.status === 'esuat' && (
                <p className={styles['admin-livrare-eroare']} data-css="admin-livrare-eroare">
                  <strong>Motiv:</strong> {motiv(e)}
                  {e.provider_status !== null && ` (HTTP ${e.provider_status})`}
                </p>
              )}
              {!readOnly && e.status === 'esuat' && (
                <div className={styles['admin-livrare-rejucare']} data-css="admin-livrare-rejucare">
                  {motivNerejucabil(e) ? (
                    // Rândul rămâne pe ecran, cu motivul scris. Ascuns, ar
                    // părea rezolvat — și exact ăsta e ecranul din care
                    // operatorul află ce NU s-a livrat.
                    <p className={styles['admin-livrare-nota']} data-css="admin-livrare-nota">{motivNerejucabil(e)}</p>
                  ) : (
                    <>
                      <Button compact variant="secondary" data-css="admin-btn-outline"
                        onClick={() => onRejoaca(e)}
                        disabled={rejucatId !== null}
                      >
                        {rejucatId === e.id ? 'Se rejoacă…' : 'Rejoacă prin fluxul lui'}
                      </Button>
                      <span className={styles['admin-livrare-nota']} data-css="admin-livrare-nota">
                        Mesajul se reconstruiește din șablon și din datele de acum ale
                        destinatarului — nu se reia textul de mai jos.
                      </span>
                    </>
                  )}
                </div>
              )}
              <pre className={styles['admin-livrare-text']} data-css="admin-livrare-text">{e.text_email || '(fără text)'}</pre>
            </div>
          )}
        </div>
      ))}
      {gol && <div className={shared1['admin-empty']} data-css="admin-empty">{gol}</div>}
    </div>
  </div>
);
