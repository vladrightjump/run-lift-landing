import adminStyles from '../../../components/AdminStyles.module.css';
import { Button } from '../../../../../shared/ui/Button';
import type { AdminWorkoutRow } from '../api';

/** Momentul salvării, scurt. Primește un timestamptz din DB (cu fus), nu ISO
 *  local — de asta nu e `candScurt` din `reperele.ts`, care cere altceva. */
const candSalvat = (iso: string): string =>
  new Date(iso).toLocaleString('ro-RO', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });

type Props = {
  numar: number;
  versiuni: AdminWorkoutRow[];
  ocupat: boolean;
  onRevino: (id: string) => void;
};

/** Versiunile înlocuite ale săptămânii deschise, cu drumul înapoi la oricare. */
export const VersiuniSaptamana = ({ numar, versiuni, ocupat, onRevino }: Props) => (
  <div className={adminStyles['admin-config-grup']} data-css="admin-config-grup">
    <h3>Versiuni anterioare ale Săptămânii {numar}</h3>
    <p className={adminStyles['admin-config-hint']} data-css="admin-config-hint">
      Doar editările de conținut lasă o versiune. Ascunderea și arătarea nu — altfel lista
      ar fi plină de rânduri identice.
    </p>
    {/* Aceleași clase ca istoricul ediției din tabul „Evenimentul" — e
        aceeași listă, cu aceeași treabă. */}
    <div className={adminStyles['admin-table-wrap']} data-css="admin-table-wrap">
      <div className={adminStyles['admin-table']} data-css="admin-table">
        {versiuni.map((v) => (
          <div key={v.id} className={adminStyles['admin-row']} data-css="admin-row">
            <span className={adminStyles['admin-cell-name']} data-css="admin-cell-name">{v.titlu || '(fără titlu)'}</span>
            <span className={adminStyles['admin-cell-date']} data-css="admin-cell-date">{candSalvat(v.creat_la)}</span>
            <Button compact variant="ghost" data-css="admin-btn-ghost"
              onClick={() => onRevino(v.id)}
              disabled={ocupat}
            >
              Revino la ea
            </Button>
          </div>
        ))}
      </div>
    </div>
  </div>
);
