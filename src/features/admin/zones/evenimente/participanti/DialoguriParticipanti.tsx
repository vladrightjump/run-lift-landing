import shared1 from '../EvenimenteStyles.module.css';
import adminStyles from '../../../components/AdminStyles.module.css';
import { Dialog } from '../../../../../shared/ui/Dialog';
import { DialogPrezenta } from '../DialogPrezenta';
import type { Participanti } from './useParticipanti';

/** Prezența unui rând și confirmarea ștergerii lui. */
export const DialoguriParticipanti = ({ participanti: p }: { participanti: Participanti }) => {
  const { prezentaRow, confirmRow } = p;
  return (
    <>
      {prezentaRow && (
        <DialogPrezenta
          rand={prezentaRow}
          ocupat={p.randuriOcupate.has(prezentaRow.id)}
          onSalveaza={(date) => p.salveazaPrezenta(prezentaRow, date)}
          onInchide={() => p.setPrezentaRow(null)}
        />
      )}

      {confirmRow && (
        <Dialog titlu="Ștergi înscrierea?" rol="alertdialog" onInchide={() => p.setConfirmRow(null)}>
          <p>
            <strong>{confirmRow.nume}</strong> ({confirmRow.email}) va fi șters din listă.
            Poți anula imediat după, din notificarea de jos.
          </p>
          <div className={adminStyles['admin-confirm-actions']} data-css="admin-confirm-actions">
            <button
              type="button"
              className={shared1['admin-confirm-delete']} data-css="admin-confirm-delete"
              onClick={() => {
                p.sterge(confirmRow);
                p.setConfirmRow(null);
              }}
            >
              Da, șterge
            </button>
            <button type="button" className={adminStyles['admin-confirm-cancel']} data-css="admin-confirm-cancel" onClick={() => p.setConfirmRow(null)}>
              Anulează
            </button>
          </div>
        </Dialog>
      )}
    </>
  );
};
