import { useState, type MouseEventHandler } from 'react';
import { DesktopIcon, DeviceMobileIcon, XIcon } from '@phosphor-icons/react';
import { Dialog } from '../../../../shared/ui/Dialog';
import { CardSaptamana } from '../../../antrenament/index';
import adminRoot from '../../components/RadacinaAdmin.module.css';
import styles from './AdminAntrenamentTab.module.css';

type Saptamana = { numar: number | string; titlu: string; corp: string };

const ContinutPrevizualizare = ({ numar, titlu, corp }: Saptamana) => (
  titlu.trim() || corp.trim()
    ? <CardSaptamana numar={numar} titlu={titlu} corp={corp} nivelTitlu="h3" className={styles['admin-previz-saptamana']} />
    : <div className={styles['previz-goala']}>
        <span>Săptămâna {numar}</span>
        <strong>Previzualizarea antrenamentului</strong>
        <p>Adaugă un titlu sau o fază ca să vezi cardul aici.</p>
      </div>
);

export const PrevizualizareSaptamana = ({ saptamana, onDeschide }: { saptamana: Saptamana; onDeschide: MouseEventHandler<HTMLButtonElement> }) => (
  <section className={styles['previz-laterala']} aria-label={saptamana.titlu.trim() || saptamana.corp.trim() ? 'Așa se va vedea pe pagină' : undefined}>
    <div className={styles['previz-antet']}>
      <strong>Vedere sportiv</strong>
      <span><i aria-hidden="true" /> În timp real</span>
    </div>
    <ContinutPrevizualizare {...saptamana} />
    <button type="button" className={styles['mareste-previz']} aria-haspopup="dialog" onClick={onDeschide}>
      Deschide previzualizarea <DesktopIcon size={17} aria-hidden="true" />
    </button>
  </section>
);

export const DialogPrevizualizareSaptamana = ({ saptamana, onInchide }: { saptamana: Saptamana; onInchide: () => void }) => {
  const [latime, setLatime] = useState<'telefon' | 'desktop'>('telefon');
  return (
    <Dialog titlu="Previzualizare sportiv" clasa={styles['dialog-previz']} onInchide={onInchide}>
      <div className={styles['bara-previz']}>
        <div className={`${styles.segmentat} ${styles.dispozitive}`} role="group" aria-label="Dispozitivul de previzualizare">
          <button type="button" aria-pressed={latime === 'telefon'} onClick={() => setLatime('telefon')}>
            <DeviceMobileIcon size={17} aria-hidden="true" /> Telefon
          </button>
          <button type="button" aria-pressed={latime === 'desktop'} onClick={() => setLatime('desktop')}>
            <DesktopIcon size={17} aria-hidden="true" /> Desktop
          </button>
        </div>
        <button type="button" className={adminRoot['admin-btn-ghost']} data-css="admin-btn-ghost" onClick={onInchide}>
          <XIcon size={17} aria-hidden="true" /> Închide
        </button>
      </div>
      <div className={styles['scena-previz']}>
        <div className={styles['ecran-previz']} data-dispozitiv={latime} aria-label="Cardul din previzualizare">
          <ContinutPrevizualizare {...saptamana} />
        </div>
      </div>
    </Dialog>
  );
};
