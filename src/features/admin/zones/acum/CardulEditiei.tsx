import styles from './EcranAcum.module.css';
import { useId } from 'react';
import { Card } from '../../../../shared/ui/Card';
import { Button } from '../../../../shared/ui/Button';
import type { EventConfig } from '../../../../shared/content/eventConfig';
import { Icon } from '../../../../shared/ui/Icon';
import type { FazaSite } from '../../data/stareCurenta';
import { reperulUrmator, ziLunga } from './acum';
import { InelOcupare } from './InelOcupare';

/** Ediția curentă: cât s-a ocupat și ce termen urmează. */
export const CardulEditiei = ({
  config,
  inscrisi,
  asteptare,
  acum,
  faza,
  onParticipanti,
  onEditieNoua,
}: {
  config: EventConfig;
  inscrisi: number | null;
  asteptare: number | null;
  acum: Date;
  faza: FazaSite;
  onParticipanti: () => void;
  onEditieNoua: () => void;
}) => {
  const idTitlu = useId();
  const reper = reperulUrmator(config, acum);
  const ziStart = config.start.slice(0, 10);
  if (faza === 'dupa-cursa' && !reper) {
    return (
      <Card as="section" className={styles['admin-acum-card']} data-css={"admin-acum-card"} aria-labelledby={idTitlu}>
        <h2 className={styles['admin-acum-titlu']} data-css={"admin-acum-titlu"} id={idTitlu}>
          Ediția {config.number} s-a încheiat
        </h2>
        <p className={styles['admin-acum-card-text']} data-css={"admin-acum-card-text"}>Nicio ediție nouă anunțată. Pornește-o când știi data.</p>
        <Button compact variant="ghost" data-css="admin-buton" onClick={onEditieNoua}>
          Pornește ediția următoare
        </Button>
      </Card>
    );
  }
  return (
    <Card as="section" className={styles['admin-acum-card']} data-css={"admin-acum-card"} aria-labelledby={idTitlu}>
      <div className={styles['admin-acum-editie']} data-css={"admin-acum-editie"}>
        {inscrisi === null ? (
          <div className={styles['admin-schelet'] + ' ' + styles['admin-schelet--inel']} data-css={"admin-schelet admin-schelet--inel"} />
        ) : (
          <InelOcupare ocupate={inscrisi} total={config.slots.total} />
        )}
        <div>
          <h2 className={styles['admin-acum-titlu']} data-css={"admin-acum-titlu"} id={idTitlu}>
            Ediția {config.number} · {ziLunga(ziStart).toLowerCase()}
          </h2>
          <p className={styles['admin-acum-card-text']} data-css={"admin-acum-card-text"}>
            {inscrisi === null ? 'Se încarcă înscrierile…' : `${inscrisi} din ${config.slots.total} înscriși`}
            {asteptare ? ` · ${asteptare} în așteptare` : ''}
          </p>
          {reper && (
            <p className={styles['admin-acum-card-text']} data-css={"admin-acum-card-text"}>
              {reper.eticheta} {reper.cand}
            </p>
          )}
        </div>
      </div>
      <button type="button" className={styles['admin-link']} data-css={"admin-link"} onClick={onParticipanti}>
        Participanți <Icon nume="dreapta" marime={16} />
      </button>
    </Card>
  );
};
