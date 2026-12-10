import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { defaultCrop, groupPhotos, photoSource, type GroupSettings } from '../../../shared/content/groupHome';
import { GroupPhoto } from '../../../shared/ui/GroupPhoto';
import styles from './CommunityHome.module.css';

type Photo = (typeof groupPhotos)[number];
export const runningPhoto = groupPhotos.find(photo => photo.id === 'tree-lined-group-run') ?? groupPhotos[0];

export function GroupPhotoDialog({ photo, close, move, atStart, atEnd }: {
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
        <button type="button" className={styles.circle} onClick={() => move(-1)} disabled={atStart} aria-label="Fotografia anterioară">‹</button>
        <button type="button" className={styles.circle} onClick={() => move(1)} disabled={atEnd} aria-label="Fotografia următoare">›</button>
      </>}
      <button type="button" className={`${styles.circle} ${styles.closePhoto}`} autoFocus aria-label="Închide fotografia" onClick={() => dialog.current?.close()}>×</button>
    </div>
  </dialog>;
}

export function GroupGallery({ crops, hiddenPhotos }: Pick<GroupSettings, 'crops' | 'hiddenPhotos'>) {
  const photos = groupPhotos.filter(photo => !hiddenPhotos.includes(photo.id));
  if (photos.length === 0) return null;
  return <GallerySlides key={photos.map(photo => photo.id).join(',')} photos={photos} crops={crops} />;
}

function GallerySlides({ photos, crops }: { photos: Photo[]; crops: GroupSettings['crops'] }) {
  const track = useRef<HTMLUListElement>(null);
  const thumbnails = useRef<HTMLDivElement>(null);
  const scrollTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [active, setActive] = useState(0);
  const [open, setOpen] = useState(false);
  const last = photos.length - 1;
  useEffect(() => () => clearTimeout(scrollTimer.current), []);
  useEffect(() => {
    const strip = thumbnails.current;
    const selected = strip?.children[active];
    if (!strip || !selected) return;
    const thumb = selected.getBoundingClientRect();
    const rail = strip.getBoundingClientRect();
    if (thumb.left < rail.left || thumb.right > rail.right) strip.scrollLeft += (thumb.left - rail.left) - (rail.width - thumb.width) / 2;
  }, [active]);

  function go(index: number, immediate = false) {
    const next = Math.max(0, Math.min(last, index));
    const list = track.current;
    const slide = list?.children[next];
    if (!list || !slide) return;
    const left = list.scrollLeft + slide.getBoundingClientRect().left - list.getBoundingClientRect().left;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    list.scrollTo({ left, behavior: immediate || reduce || Math.abs(active - next) > 3 ? 'instant' : 'smooth' });
    setActive(next);
  }

  function syncScroll() {
    if (last === 0) return;
    clearTimeout(scrollTimer.current);
    scrollTimer.current = setTimeout(() => {
      const list = track.current;
      if (!list) return;
      const [first, second] = list.children;
      const step = second.getBoundingClientRect().left - first.getBoundingClientRect().left;
      if (step) setActive(Math.max(0, Math.min(last, Math.round(list.scrollLeft / step))));
    }, 130);
  }

  function onKeys(event: KeyboardEvent<HTMLElement>, items: HTMLCollection | undefined) {
    const keys: Record<string, number> = { ArrowLeft: active - 1, ArrowRight: active + 1, Home: 0, End: last };
    if (!Object.hasOwn(keys, event.key) || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    const index = Math.max(0, Math.min(last, keys[event.key]));
    go(index);
    const item = items?.[index];
    const button = item instanceof HTMLButtonElement ? item : item?.querySelector('button');
    button?.focus({ preventScroll: true });
  }

  return <section id="training" className={`${styles.frame} ${styles.gallery}`} aria-label="Fotografii de la antrenamente">
    <ul ref={track} className={styles.track} role="list" onScroll={syncScroll} onKeyDown={event => onKeys(event, track.current?.children)}>
      {photos.map((photo, index) => <li key={photo.id}><button type="button" className={styles.slide}
        aria-current={index === active || undefined} tabIndex={index === active ? 0 : -1} aria-label={photo.title}
        onClick={() => { if (index === active) setOpen(true); else go(index); }}>
        <GroupPhoto id={photo.id} alt={photo.alt} crop={crops[photo.id] ?? defaultCrop(photo.fit)} eager={index < 3} />
        {index === active && <span className={styles.zoom} aria-hidden="true">⌕</span>}
      </button></li>)}
    </ul>
    {last > 0 && <div className={styles.galleryControls}>
      <button className={styles.circle} type="button" onClick={() => go(active - 1)} disabled={active === 0} aria-label="Fotografia anterioară">‹</button>
      <div className={styles.thumbnails} ref={thumbnails} onKeyDown={event => onKeys(event, thumbnails.current?.children)}>
        {photos.map((photo, index) => <button key={photo.id} className={styles.thumbnail} type="button"
          aria-label={photo.title} aria-pressed={index === active} tabIndex={index === active ? 0 : -1} onClick={() => go(index)}>
          <GroupPhoto id={photo.id} alt="" crop={crops[photo.id] ?? defaultCrop(photo.fit)} thumb />
        </button>)}
      </div>
      <button className={styles.circle} type="button" onClick={() => go(active + 1)} disabled={active === last} aria-label="Fotografia următoare">›</button>
    </div>}
    {open && <GroupPhotoDialog photo={photos[active]} close={() => {
      setOpen(false);
      (track.current?.children[active]?.querySelector('button'))?.focus({ preventScroll: true });
    }} move={last > 0 ? direction => go(active + direction, true) : undefined} atStart={active === 0} atEnd={active === last} />}
  </section>;
}
