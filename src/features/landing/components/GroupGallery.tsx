import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';
import { CaretLeftIcon } from '@phosphor-icons/react/CaretLeft';
import { CaretRightIcon } from '@phosphor-icons/react/CaretRight';
import { XIcon } from '@phosphor-icons/react/X';
import { defaultCrop, groupPhotos, photoSource, type GroupSettings } from '../../../shared/content/groupHome';
import { GroupPhoto } from '../../../shared/ui/GroupPhoto';
import styles from './GroupGallery.module.css';

type Photo = (typeof groupPhotos)[number];

function GroupPhotoDialog({ photo, close, move, atStart, atEnd }: {
  photo: Photo; close: () => void; move?: (direction: number) => void; atStart?: boolean; atEnd?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = dialog.current;
    if (node && !node.open) node.showModal();
  }, []);
  return <dialog ref={dialog} className={styles.photoDialog} aria-label={photo.alt} onClose={close}
    onKeyDown={event => {
      if (move && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
        event.preventDefault();
        move(event.key === 'ArrowLeft' ? -1 : 1);
      }
    }}>
    <img src={photoSource(photo.id, 'full')} alt={photo.alt} />
    <div className={styles.viewerControls}>
      {move && <>
        <button type="button" className={styles.circle} onClick={() => move(-1)} disabled={atStart} aria-label="Fotografia anterioară"><CaretLeftIcon aria-hidden="true" /></button>
        <button type="button" className={styles.circle} onClick={() => move(1)} disabled={atEnd} aria-label="Fotografia următoare"><CaretRightIcon aria-hidden="true" /></button>
      </>}
      <button type="button" className={`${styles.circle} ${styles.closePhoto}`} autoFocus aria-label="Închide fotografia" onClick={() => dialog.current?.close()}><XIcon aria-hidden="true" /></button>
    </div>
  </dialog>;
}

export function GroupGallery({ crops, hiddenPhotos }: Pick<GroupSettings, 'crops' | 'hiddenPhotos'>) {
  const photos = groupPhotos.filter(photo => !hiddenPhotos.includes(photo.id));
  if (photos.length === 0) return null;
  return <GallerySlats key={photos.map(photo => photo.id).join(',')} photos={photos} crops={crops} />;
}

/**
 * Fotografiile stau în fâșii, iar cea aleasă se lărgește și își arată numele. O alegi cu un clic,
 * trăgând peste fâșii, cu lupa de pe riglă sau din săgeți; un clic pe cea aleasă o deschide întreagă.
 */
function GallerySlats({ photos, crops }: { photos: Photo[]; crops: GroupSettings['crops'] }) {
  const slats = useRef<HTMLUListElement>(null);
  const drag = useRef<{ x: number; from: number; moved: boolean } | null>(null);
  const last = photos.length - 1;
  const [active, setActive] = useState(Math.min(1, last));
  const [open, setOpen] = useState(false);
  const go = (index: number) => setActive(Math.max(0, Math.min(last, index)));
  const focusActive = (index: number) => slats.current?.children[index]?.querySelector('button')?.focus({ preventScroll: true });

  function onKeys(event: KeyboardEvent<HTMLElement>) {
    // Trasul s-a terminat; altfel Enter pe fotografie ar fi luat drept clicul de la capătul lui.
    drag.current = null;
    const keys: Record<string, number> = { ArrowLeft: active - 1, ArrowRight: active + 1, Home: 0, End: last };
    if (!Object.hasOwn(keys, event.key) || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    const index = Math.max(0, Math.min(last, keys[event.key]));
    go(index);
    focusActive(index);
  }

  function onDrag(event: PointerEvent<HTMLElement>) {
    const start = drag.current;
    if (!start || !event.buttons) return;
    const steps = Math.round((start.x - event.clientX) / Math.max(56, event.currentTarget.clientWidth / photos.length));
    if (steps && !start.moved) {
      start.moved = true;
      event.currentTarget.setPointerCapture?.(event.pointerId);
    }
    if (start.moved) go(start.from + steps);
  }

  function choose(index: number) {
    if (drag.current?.moved) return;
    if (index === active) setOpen(true);
    else go(index);
  }

  return <section id="training" className={styles.gallery} aria-label="Fotografii de la antrenamente">
    <ul ref={slats} className={styles.slats} role="list" onKeyDown={onKeys} onDragStart={event => event.preventDefault()}
      onPointerDown={event => { drag.current = { x: event.clientX, from: active, moved: false }; }} onPointerMove={onDrag}>
      {photos.map((photo, index) => <li key={photo.id} data-distance={Math.min(3, Math.abs(index - active))}><button type="button" className={styles.slat}
        aria-current={index === active || undefined} tabIndex={index === active ? 0 : -1} aria-label={photo.title} onClick={() => choose(index)}>
        <GroupPhoto id={photo.id} alt={photo.alt} crop={crops[photo.id] ?? defaultCrop(photo.fit)} eager={Math.abs(index - active) < 3} />
        {index === active && <span className={styles.nume}><strong>{photo.title}</strong>{last > 0 && <span>{index + 1} din {photos.length}</span>}</span>}
      </button></li>)}
    </ul>
    {last > 0 && <div className={styles.rigla} style={{ '--loc': active / last, '--pasi': last } as CSSProperties}>
      <span aria-hidden="true" className={styles.liniute} />
      <input className={styles.glisor} type="range" min="0" max={last} step="1" value={active} onChange={event => go(Number(event.target.value))}
        aria-label="Alege fotografia" aria-valuetext={`${photos[active].title}, ${active + 1} din ${photos.length}`} />
      <span aria-hidden="true" className={styles.lupa}><span className={styles.liniute} /></span>
    </div>}
    {open && <GroupPhotoDialog photo={photos[active]} close={() => { setOpen(false); focusActive(active); }}
      move={last > 0 ? direction => go(active + direction) : undefined} atStart={active === 0} atEnd={active === last} />}
  </section>;
}
