import adminStyles from '../../../components/AdminStyles.module.css';
import { Dialog } from '../../../../../shared/ui/Dialog';
import { Button } from '../../../../../shared/ui/Button';
import type { AdminWorkoutRow } from '../api';

type PropsStergere = {
  saptamana: AdminWorkoutRow;
  onInchide: () => void;
  onSterge: () => void;
};

export const DialogStergeSaptamana = ({ saptamana, onInchide, onSterge }: PropsStergere) => (
  <Dialog
    titlu={`Ștergi Săptămâna ${saptamana.numar}?`}
    rol="alertdialog"
    onInchide={onInchide}
  >
    <p>
      „{saptamana.titlu || '(fără titlu)'}" dispare cu tot cu versiunile ei, iar săptămânile
      de după se renumerotează. Nu se poate anula.
    </p>
    <div className={adminStyles['admin-table-actions']} data-css="admin-table-actions">
      <Button compact variant="ghost" data-css="admin-btn-ghost" onClick={onInchide}>
        Nu șterge
      </Button>
      <Button compact data-css="admin-btn-accent"
        onClick={onSterge}
      >
        Șterge săptămâna
      </Button>
    </div>
  </Dialog>
);

type PropsParasire = {
  onInchide: () => void;
  onRenunta: () => void;
};

export const DialogTextNesalvat = ({ onInchide, onRenunta }: PropsParasire) => (
  <Dialog
    titlu="Ai text nesalvat"
    rol="alertdialog"
    onInchide={onInchide}
  >
    <p>
      Ce-ai scris în editor nu e salvat. Dacă deschizi altă săptămână acum, se pierde.
    </p>
    <div className={adminStyles['admin-table-actions']} data-css="admin-table-actions">
      <Button compact variant="ghost" data-css="admin-btn-ghost" onClick={onInchide}>
        Rămân aici
      </Button>
      <Button compact data-css="admin-btn-accent" onClick={onRenunta}>
        Renunț la text
      </Button>
    </div>
  </Dialog>
);
