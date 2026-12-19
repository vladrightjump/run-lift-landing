import adminStyles from '../../../components/AdminStyles.module.css';
import adminRoot from '../../../components/RadacinaAdmin.module.css';
import type { AdminEventConfigRow } from '../api';

type Props = {
  versiuni: AdminEventConfigRow[];
  ocupat: boolean;
  onRevino: (id: string, editie: number) => void;
};

/** Ce a fost publicat înainte; un click republică versiunea imediat. */
export const VersiuniAnterioare = ({ versiuni, ocupat, onRevino }: Props) =>
  versiuni.length > 0 && (
    <>
      <h3>Versiuni anterioare</h3>
      <div className={adminStyles['admin-table-wrap']} data-css="admin-table-wrap">
        <div className={adminStyles['admin-table']} data-css="admin-table">
          {versiuni.map((v) => (
            <div key={v.id} className={adminStyles['admin-row']} data-css="admin-row">
              <span className={adminStyles['admin-cell-name']} data-css="admin-cell-name">Ediția {v.editie}</span>
              <span className={adminStyles['admin-cell-date']} data-css="admin-cell-date">
                {v.published_at ? new Date(v.published_at).toLocaleString('ro-RO') : ''}
              </span>
              <button
                type="button"
                className={adminRoot['admin-btn-ghost']} data-css="admin-btn-ghost"
                // Republicare imediată — n-are ce căuta în paralel cu o
                // salvare sau o publicare pe același rând.
                disabled={ocupat}
                onClick={() => onRevino(v.id, v.editie)}
              >
                Revino la asta
              </button>
            </div>
          ))}
        </div>
      </div>
    </>
  );
