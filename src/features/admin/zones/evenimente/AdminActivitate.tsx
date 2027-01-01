import shared1 from './EvenimenteStyles.module.css';
import adminStyles from '../../components/AdminStyles.module.css';
import styles from './AdminActivitate.module.css';
import type { AdminEvent } from './api';
import { AdminFeedSkeleton } from './AdminSkeleton';
import { activitateVizibila } from './dashboardRezumate';
import { ziLunaOra } from '../../../../shared/lib/formatare';

/** Ce s-a întâmplat cu rândul cuiva de pe lista de așteptare, fără să ceară nimeni. */
const ASTEPTARE: Partial<Record<string, string>> = {
  scos_din_asteptare: 'scos din așteptare, fiindcă avea și loc',
  readus_in_asteptare: 'e din nou pe lista de așteptare, la rândul lui vechi',
  nereadus_in_asteptare: 'nu s-a întors pe lista de așteptare, fiindcă e plină',
};

/**
 * „Activitate recentă" — ce s-a întâmplat în backoffice FĂRĂ organizator.
 *
 * Trăia în mijlocul lui `AdminDashboard`, deși nu are nevoie decât de lista de
 * evenimente: nicio stare, niciun handler, niciun context. Era exact genul de
 * bucată pe care o sari de fiecare dată când cauți altceva în fișier.
 *
 * Feed-ul e comun tuturor edițiilor, deci nu primește `editie`.
 */
export const AdminActivitate = ({ events }: { events: AdminEvent[] | null }) => (
    <section className={adminStyles['admin-table-section']} data-css="admin-table-section">
      <div className={`${adminStyles['admin-table-head']} ` + shared1['admin-wait-head']} data-css="admin-table-head admin-wait-head">
        <h2>
          Activitate recentă{' '}
          <span className={shared1['admin-wait-count']} data-css="admin-wait-count">{(events ?? []).filter(activitateVizibila).length}</span>
        </h2>
        <span className={shared1['admin-wait-note']} data-css="admin-wait-note">
          Renunțări din linkul de email, promovări automate din lista de așteptare (când se
          eliberează un loc, se umple singur), ieșiri din așteptare pentru cine avea și loc
          (și întoarceri, la un email corectat) și deschiderea edițiilor noi. Feed-ul e comun
          tuturor edițiilor.
        </span>
      </div>
      <div className={styles['admin-activity']} data-css="admin-activity">
        {(events ?? [])
          .filter(activitateVizibila)
          .map((e) => {
            if (e.tip === 'editie_noua') {
              const ed = e.detaliu?.editie;
              return (
                <div key={e.id} className={shared1['admin-activity-item']} data-css="admin-activity-item">
                  <span className={shared1['admin-activity-dot']} data-css="admin-activity-dot" />
                  <span className={styles['admin-activity-text']} data-css="admin-activity-text">
                    S-a deschis <strong>ediția {typeof ed === 'number' ? ed : '?'}</strong> —
                    înscrierile noi intră aici
                  </span>
                  <span className={styles['admin-activity-time']} data-css="admin-activity-time">{ziLunaOra(e.created_at)}</span>
                </div>
              );
            }
            const nume = typeof e.detaliu?.nume === 'string' ? e.detaliu.nume : 'Cineva';
            const email = typeof e.detaliu?.email === 'string' ? e.detaliu.email : '';
            const emailed = e.detaliu?.email_queued === true;

            // Renunțarea vine mereu însoțită, în aceeași secundă, de un
            // `auto_promote` — dacă era cineva pe listă. Nu le comasăm:
            // sunt două fapte, iar cel de-al doilea poate să LIPSEASCĂ
            // (listă goală), caz în care locul rămâne liber și trebuie văzut.
            if (e.tip === 'renuntare') {
              return (
                <div key={e.id} className={shared1['admin-activity-item']} data-css="admin-activity-item">
                  <span className={shared1['admin-activity-dot']} data-css="admin-activity-dot" />
                  <span className={styles['admin-activity-text']} data-css="admin-activity-text">
                    <strong>{nume}</strong> a renunțat la loc, din linkul din email
                    {email && <span className={styles['admin-activity-email']} data-css="admin-activity-email"> · {email}</span>}
                  </span>
                  <span className={styles['admin-activity-time']} data-css="admin-activity-time">{ziLunaOra(e.created_at)}</span>
                </div>
              );
            }

            if (ASTEPTARE[e.tip]) {
              return (
                <div key={e.id} className={shared1['admin-activity-item']} data-css="admin-activity-item">
                  <span className={shared1['admin-activity-dot']} data-css="admin-activity-dot" />
                  <span className={styles['admin-activity-text']} data-css="admin-activity-text">
                    <strong>{nume}</strong> {ASTEPTARE[e.tip]}
                    {email && <span className={styles['admin-activity-email']} data-css="admin-activity-email"> · {email}</span>}
                  </span>
                  <span className={styles['admin-activity-time']} data-css="admin-activity-time">{ziLunaOra(e.created_at)}</span>
                </div>
              );
            }

            return (
              <div key={e.id} className={shared1['admin-activity-item']} data-css="admin-activity-item">
                <span className={shared1['admin-activity-dot']} data-css="admin-activity-dot" />
                <span className={styles['admin-activity-text']} data-css="admin-activity-text">
                  <strong>{nume}</strong> promovat automat din așteptare
                  {email && <span className={styles['admin-activity-email']} data-css="admin-activity-email"> · {email}</span>}
                </span>
                <span
                  className={`${styles['admin-activity-mail']}${emailed ? ' ok' : ''}`} data-css={`admin-activity-mail${emailed ? ' ok' : ''}`}
                  title={emailed ? 'Email de confirmare trimis' : 'Emailul nu a plecat'}
                >
                  {emailed ? '✉ trimis' : '✉ eșuat'}
                </span>
                <span className={styles['admin-activity-time']} data-css="admin-activity-time">{ziLunaOra(e.created_at)}</span>
              </div>
            );
          })}
        {events === null && <AdminFeedSkeleton />}
        {events !== null && (events ?? []).filter(activitateVizibila).length === 0 && (
          <div className={shared1['admin-empty']} data-css="admin-empty">Nicio activitate încă.</div>
        )}
      </div>
    </section>
);
