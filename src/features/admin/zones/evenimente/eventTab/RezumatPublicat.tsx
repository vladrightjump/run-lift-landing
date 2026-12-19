import adminStyles from '../../../components/AdminStyles.module.css';
import styles from './RezumatPublicat.module.css';
import type { EventConfig } from '../../../../../shared/content/eventConfig';
import { descrieMoment } from '../eventConfigFields';

/** Ce e pe site acum, deasupra formularului. */
export const RezumatPublicat = ({ publicat, acum }: { publicat: EventConfig; acum: number }) => (
  <div className={adminStyles['admin-stats']} data-css="admin-stats">
    <div className={adminStyles['admin-stat']} data-css="admin-stat">
      <span className={adminStyles['admin-stat-label']} data-css="admin-stat-label">Publicat acum</span>
      <span className={`${adminStyles['admin-stat-value']} ${adminStyles['accent']}`} data-css="admin-stat-value accent">Ediția {publicat.number}</span>
    </div>
    <div className={adminStyles['admin-stat']} data-css="admin-stat">
      <span className={adminStyles['admin-stat-label']} data-css="admin-stat-label">Start</span>
      {/* Scria „2026-08-22 07:00:00" — formatul în care o ține documentul,
          nu unul în care cineva citește o dată. Ziua săptămânii e chiar
          lucrul pe care organizatorul îl verifică: o cursă mutată din
          greșeală de sâmbătă pe duminică arată identic în cifre. */}
      <span className={`${adminStyles['admin-stat-value']} ` + styles['admin-stat-value--text']} data-css="admin-stat-value admin-stat-value--text">
        {descrieMoment(publicat.start, publicat.tz, acum) || publicat.start}
      </span>
    </div>
    <div className={adminStyles['admin-stat']} data-css="admin-stat">
      <span className={adminStyles['admin-stat-label']} data-css="admin-stat-label">Locuri</span>
      <span className={adminStyles['admin-stat-value']} data-css="admin-stat-value">{publicat.slots.total}</span>
    </div>
    <div className={adminStyles['admin-stat']} data-css="admin-stat">
      <span className={adminStyles['admin-stat-label']} data-css="admin-stat-label">Pagina arată</span>
      <span className={adminStyles['admin-stat-value']} data-css="admin-stat-value">
        {publicat.showComingSoon ? 'Coming Soon' : 'Landing'}
      </span>
    </div>
  </div>
);
