import { useRef, useState, type CSSProperties } from 'react';
import { PauseIcon } from '@phosphor-icons/react/Pause';
import { PlayIcon } from '@phosphor-icons/react/Play';
import { defaultCrop, groupPhotos, type GroupSettings } from '../../../shared/content/groupHome';
import { INSTAGRAM_URL } from '../../../shared/lib/config';
import { Button } from '../../../shared/ui/Button';
import { GroupPhoto } from '../../../shared/ui/GroupPhoto';
import { useEsteTelefon } from '../../../shared/ui/useEsteTelefon';
import { useAparut, useViteza } from '../lib/miscare';
import { GroupPhotoDialog } from './GroupPhotoDialog';
import styles from './GroupGallery.module.css';

/** Atâtea fotografii una sub alta umplu înălțimea galeriei; sub atât, o coloană n-are ce derula. */
const PE_COLOANA = 3;

/**
 * Fotografiile curg pe coloane, una în sus și una în jos. Fiecare coloană e scrisă de două ori,
 * ca bucla să nu aibă capăt; a doua copie e ascunsă pentru cititoarele de ecran. Când derulezi pagina, curg mai repede. Un clic pe o
 * fotografie o deschide întreagă, iar de la tastatură toate se văd din butonul de lângă titlu.
 */
export function GroupGallery({ crops, hiddenPhotos }: Pick<GroupSettings, 'crops' | 'hiddenPhotos'>) {
  const photos = groupPhotos.filter(photo => !hiddenPhotos.includes(photo.id));
  const [open, setOpen] = useState<number | null>(null);
  const [stopped, setStopped] = useState(false);
  const { loc, aparut } = useAparut<HTMLElement>();
  const flow = useRef<HTMLDivElement>(null);
  useViteza(flow);
  const wanted = useEsteTelefon() ? 2 : 4;
  if (photos.length === 0) return null;
  const moving = photos.length >= PE_COLOANA;
  const count = moving ? Math.min(wanted, Math.floor(photos.length / PE_COLOANA)) : photos.length;
  const columns = Array.from({ length: count }, (_, column) =>
    photos.map((photo, index) => ({ photo, index })).filter(({ index }) => index % count === column));

  return <section ref={loc} data-aparut={aparut} id="training" className={styles.gallery} aria-label="Fotografii de la antrenamente">
    <div className={styles.text}>
      <h2><span className={styles.rand}><span>Așa arată</span></span>{' '}<span className={styles.rand}><span>la noi</span></span></h2>
      <p>Alergăm în parc, ridicăm greutăți și ne încurajăm unii pe alții.</p>
      <div className={styles.actions}>
        <Button compact variant="secondary" className={styles.button} onClick={() => setOpen(0)}>Vezi fotografiile</Button>
        <Button compact variant="secondary" className={styles.button} href={INSTAGRAM_URL}>Mai multe pe Instagram</Button>
      </div>
    </div>
    <div className={styles.flow}>
      <div ref={flow} className={styles.columns} data-stopped={stopped || open !== null || undefined} style={{ '--count': count } as CSSProperties}>
        {columns.map((column, at) => <ul key={at} className={moving ? styles.column : styles.still} role="list" style={{ '--photos': column.length } as CSSProperties}>
          {(moving ? [false, true] : [false]).map(copy => column.map(({ photo, index }) => <li key={photo.id + copy} aria-hidden={copy || undefined}>
            <button type="button" className={styles.photo} tabIndex={-1} aria-label={photo.title} onClick={() => setOpen(index)}>
              <GroupPhoto id={photo.id} alt={photo.alt} crop={crops[photo.id] ?? defaultCrop(photo.fit)} />
              <span>{photo.title}</span>
            </button>
          </li>))}
        </ul>)}
      </div>
      {moving && <button type="button" className={styles.pause} aria-pressed={stopped} aria-label="Oprește mișcarea fotografiilor" onClick={() => setStopped(!stopped)}>
        {stopped ? <PlayIcon weight="fill" aria-hidden="true" /> : <PauseIcon weight="fill" aria-hidden="true" />}
      </button>}
    </div>
    {open !== null && <GroupPhotoDialog photos={photos} index={Math.min(open, photos.length - 1)} move={setOpen} close={() => setOpen(null)} />}
  </section>;
}
