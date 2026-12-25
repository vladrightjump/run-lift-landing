import { useEffect, useRef } from 'react';
import { CaretLeftIcon } from '@phosphor-icons/react/CaretLeft';
import { CaretRightIcon } from '@phosphor-icons/react/CaretRight';
import { XIcon } from '@phosphor-icons/react/X';
import { photoSource, type groupPhotos } from '../../../shared/content/groupHome';
import styles from './GroupPhotoDialog.module.css';

export type Photo = (typeof groupPhotos)[number];

/** O fotografie pe tot ecranul; din săgeți treci la celelalte. */
export function GroupPhotoDialog({ photos, index, move, close }: { photos: Photo[]; index: number; move: (index: number) => void; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const photo = photos[index], last = photos.length - 1;
  const go = (to: number) => { if (to >= 0 && to <= last) move(to); };
  useEffect(() => {
    const node = dialog.current;
    if (node && !node.open) node.showModal();
  }, []);
  return <dialog ref={dialog} className={styles.dialog} aria-label={photo.alt} onClose={close}
    onKeyDown={event => {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      event.preventDefault();
      go(index + (event.key === 'ArrowLeft' ? -1 : 1));
    }}>
    <img src={photoSource(photo.id, 'full')} alt={photo.alt} />
    <div className={styles.controls}>
      {last > 0 && <>
        <button type="button" className={styles.circle} onClick={() => go(index - 1)} disabled={index === 0} aria-label="Fotografia anterioară"><CaretLeftIcon aria-hidden="true" /></button>
        <button type="button" className={styles.circle} onClick={() => go(index + 1)} disabled={index === last} aria-label="Fotografia următoare"><CaretRightIcon aria-hidden="true" /></button>
      </>}
      <button type="button" className={`${styles.circle} ${styles.close}`} autoFocus aria-label="Închide fotografia" onClick={() => dialog.current?.close()}><XIcon aria-hidden="true" /></button>
    </div>
    <p className={styles.name} aria-live="polite"><strong>{photo.title}</strong>{last > 0 && <span>{index + 1} din {photos.length}</span>}</p>
  </dialog>;
}
