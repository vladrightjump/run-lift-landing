import adminStyles from '../../../components/AdminStyles.module.css';
import { Dialog } from '../../../../../shared/ui/Dialog';
import { Button } from '../../../../../shared/ui/Button';
import type { ComandaAcum } from '../api';

type Props = {
  comanda: ComandaAcum;
  /** Sondajul pentru mâine e deja în grup. */
  sondajMainePlecat: boolean;
  onInchide: () => void;
  onTrimite: () => void;
};

/** Întreabă înainte de o comandă care scrie în grup. */
export const DialogComanda = ({ comanda, sondajMainePlecat, onInchide, onTrimite }: Props) => (
  <Dialog
    titlu={comanda === 'send_poll' ? 'Trimiți sondajul acum?' : 'Trimiți reminderul acum?'}
    rol="alertdialog"
    onInchide={onInchide}
  >
    <p>
      {comanda === 'send_poll'
        ? sondajMainePlecat
          ? 'Sondajul pentru mâine e deja în grup. Botul postează unul NOU, iar cel vechi rămâne: membrii vor vedea două. Trimite doar dacă primul s-a pierdut.'
          : 'Botul postează în grup sondajul pentru antrenamentul de mâine.'
        : 'Botul scrie în grup și îi pomenește pe membrii activi care n-au răspuns încă la sondajul de mâine.'}
    </p>
    <div className={adminStyles['admin-table-actions']} data-css="admin-table-actions">
      <Button compact variant="ghost" data-css="admin-btn-ghost" onClick={onInchide}>
        Nu trimite
      </Button>
      <Button compact data-css="admin-btn-accent"
        onClick={onTrimite}
      >
        Trimite
      </Button>
    </div>
  </Dialog>
);
