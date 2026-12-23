import shared1 from '../EvenimenteStyles.module.css';
import adminStyles from '../../../components/AdminStyles.module.css';
import { Button } from '../../../../../shared/ui/Button';
import type { AdminRegistration } from '../api';

type Props = {
  participanti: AdminRegistration[];
  readOnly: boolean;
  /** Participantul căruia îi pleacă acum confirmarea. */
  sendingId: string | null;
  onTrimite: (p: AdminRegistration) => void;
};

/** Participanții care nu apar deloc în jurnal, cu confirmarea la un clic distanță. */
export const FaraEmail = ({ participanti, readOnly, sendingId, onTrimite }: Props) => (
  <div className={adminStyles['admin-table-wrap']} data-css="admin-table-wrap">
    <div className={`${adminStyles['admin-table']} ` + shared1['admin-wait']} data-css="admin-table admin-wait">
      <div className={`${adminStyles['admin-row']} ` + shared1['admin-row-head']} data-css="admin-row admin-row-head">
        <span>#</span>
        <span>Nume</span>
        <span>Telefon</span>
        <span>Email</span>
        <span>Înscris</span>
        <span className="right">Status</span>
      </div>
      {participanti.map((p, i) => (
        <div key={p.id} className={adminStyles['admin-row']} data-css="admin-row">
          <span className={shared1['admin-cell-nr']} data-css="admin-cell-nr">{String(i + 1).padStart(2, '0')}</span>
          <span className={adminStyles['admin-cell-name']} data-css="admin-cell-name">{p.nume}</span>
          <a className={shared1['admin-cell-link']} data-css="admin-cell-link" href={`tel:${p.telefon}`}>
            {p.telefon}
          </a>
          <a className={shared1['admin-cell-link'] + ' ellipsis'} data-css="admin-cell-link ellipsis" href={`mailto:${p.email}`}>
            {p.email}
          </a>
          <span className={adminStyles['admin-cell-date']} data-css="admin-cell-date">
            {new Date(p.created_at).toLocaleDateString('ro-RO')}
          </span>
          <span className={shared1['admin-cell-actions']} data-css="admin-cell-actions">
            {readOnly ? (
              <span className={shared1['admin-mail-badge'] + ' niciunul'} data-css="admin-mail-badge niciunul">niciun email</span>
            ) : (
              <Button compact variant="secondary" data-css="admin-btn-outline"
                onClick={() => onTrimite(p)}
                disabled={sendingId !== null}
                title={`Trimite confirmarea către ${p.email}`}
              >
                {sendingId === p.id ? 'Se trimite…' : 'Trimite confirmarea'}
              </Button>
            )}
          </span>
        </div>
      ))}
      {participanti.length === 0 && (
        <div className={shared1['admin-empty']} data-css="admin-empty">
          Toți participanții ediției au primit cel puțin un email.
        </div>
      )}
    </div>
  </div>
);
