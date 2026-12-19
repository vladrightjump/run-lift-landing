import shared1 from '../EvenimenteStyles.module.css';
import adminStyles from '../../../components/AdminStyles.module.css';
import styles from './DialogPublicare.module.css';
import { useMemo } from 'react';
import type { EventConfig } from '../../../../../shared/content/eventConfig';
import { Dialog } from '../../../../../shared/ui/Dialog';
import { ETICHETE_SECTIUNI } from './ajutoare';
import { diferenteFataDePublicat, esteComparabil } from './diferente';

type Props = {
  ciorna: EventConfig;
  publicat: EventConfig | null;
  onPublica: () => void;
  onInchide: () => void;
};

/** Confirmarea publicării, cu ce se schimbă pe site față de acum. */
export const DialogPublicare = ({ ciorna, publicat, onPublica, onInchide }: Props) => {
  const diferente = useMemo(
    () => diferenteFataDePublicat(publicat, ciorna, ETICHETE_SECTIUNI),
    [ciorna, publicat]
  );

  return (
    <Dialog
      titlu={`Publici ediția ${ciorna.number}?`}
      rol="alertdialog"
      onInchide={onInchide}
    >
        <p>
          Se <strong>salvează ciorna așa cum arată acum</strong>, apoi se publică. Site-ul
          public trece pe configul ăsta imediat, fără deploy. Vizitatorii vor vedea{' '}
          <strong>{ciorna.showComingSoon ? 'Coming Soon' : 'landing-ul cu înscrieri'}</strong>.
        </p>

        {/* CE se schimbă, nu doar ce se va vedea.
            Singurul click ireversibil din backoffice era și singurul fără o
            listă sub el: „vizitatorii vor vedea landing-ul" e adevărat și
            când ai mutat cursa cu o săptămână din greșeală. */}
        {!esteComparabil(publicat, ciorna) ? (
          <p className={adminStyles['admin-confirm-note']} data-css="admin-confirm-note">
            Prima publicare a ediției {ciorna.number} — nu există o versiune anterioară a ei cu
            care să se compare.
          </p>
        ) : diferente.length === 0 ? (
          <p className={adminStyles['admin-confirm-note']} data-css="admin-confirm-note">
            Nimic nu se schimbă față de ce e publicat acum.
          </p>
        ) : (
          <>
            <p className={adminStyles['admin-confirm-note']} data-css="admin-confirm-note">Față de ce e publicat acum se schimbă:</p>
            <dl className={shared1['admin-mostenire'] + " " + styles['admin-diferente']} data-css="admin-mostenire admin-diferente">
              {diferente.map((d) => (
                <div key={d.eticheta}>
                  <dt>{d.eticheta}</dt>
                  <dd>
                    <span className={styles['admin-diferenta-inainte']} data-css="admin-diferenta-inainte">{d.inainte}</span>
                    <span className={styles['admin-diferenta-sageata']} data-css="admin-diferenta-sageata" aria-hidden="true">
                      →
                    </span>
                    <span className={styles['admin-diferenta-acum']} data-css="admin-diferenta-acum">{d.acum}</span>
                  </dd>
                </div>
              ))}
            </dl>
          </>
        )}
        <p className={adminStyles['admin-confirm-note']} data-css="admin-confirm-note">
          Share preview-ul (WhatsApp/Facebook) rămâne pe datele build-ului deployat până la
          următorul deploy — scraper-ele nu rulează JS, deci meta nu se poate schimba la
          runtime. Versiunea publicată acum rămâne salvată, deci poți reveni la ea.
        </p>
        <div className={adminStyles['admin-confirm-actions']} data-css="admin-confirm-actions">
          <button type="button" className={adminStyles['admin-btn-accent']} data-css="admin-btn-accent" onClick={onPublica}>
            Da, publică
          </button>
          <button
            type="button"
            className={adminStyles['admin-confirm-cancel']} data-css="admin-confirm-cancel"
            onClick={onInchide}
          >
            Anulează
          </button>
        </div>
    </Dialog>
  );
};
