import { useEffect, useRef, type KeyboardEvent } from 'react';
import { defaultCrop, groupPhotos, type GroupSettings } from '../../../../shared/content/groupHome';
import { GroupPhoto } from '../../../../shared/ui/GroupPhoto';
import styles from './GroupHomeEditor.module.css';

export function GroupPhotoPicker({ selected, onSelect, crops, hiddenPhotos }: Pick<GroupSettings, 'crops' | 'hiddenPhotos'> & {
  selected: string;
  onSelect: (id: string) => void;
}) {
  const strip = useRef<HTMLDivElement>(null);
  const index = groupPhotos.findIndex(photo => photo.id === selected);
  const last = groupPhotos.length - 1;
  const hidden = new Set(hiddenPhotos);

  useEffect(() => {
    const rail = strip.current;
    const button = rail?.children[index];
    if (!rail || !button) return;
    const bounds = rail.getBoundingClientRect();
    const thumbnail = button.getBoundingClientRect();
    if (thumbnail.left < bounds.left || thumbnail.right > bounds.right) {
      rail.scrollLeft += thumbnail.left - bounds.left - (bounds.width - thumbnail.width) / 2;
    }
  }, [index]);

  function onKeys(event: KeyboardEvent<HTMLDivElement>) {
    const positions: Record<string, number> = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: last };
    if (!Object.hasOwn(positions, event.key) || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    const next = Math.max(0, Math.min(last, positions[event.key]));
    onSelect(groupPhotos[next].id);
    const button = event.currentTarget.children[next];
    if (button instanceof HTMLButtonElement) button.focus({ preventScroll: true });
  }

  return <div className={styles.photoPicker} role="group" aria-label="Caruselul fotografiilor">
    <div className={styles.photoNavigation}>
      <button type="button" className={styles.photoArrow} aria-label="Fotografia anterioară"
        disabled={index === 0} onClick={() => onSelect(groupPhotos[index - 1].id)}>‹</button>
      <div ref={strip} className={styles.photoStrip} onKeyDown={onKeys}>
        {groupPhotos.map(photo => <button type="button" key={photo.id} className={styles.photoThumb}
          aria-label={hidden.has(photo.id) ? photo.title + ' (scoasă)' : photo.title}
          aria-pressed={selected === photo.id} tabIndex={selected === photo.id ? 0 : -1} onClick={() => onSelect(photo.id)}>
          <GroupPhoto id={photo.id} crop={crops[photo.id] ?? defaultCrop(photo.fit)} alt="" thumb />
          {hidden.has(photo.id) && <span aria-hidden="true">Scoasă</span>}
        </button>)}
      </div>
      <button type="button" className={styles.photoArrow} aria-label="Fotografia următoare"
        disabled={index === last} onClick={() => onSelect(groupPhotos[index + 1].id)}>›</button>
    </div>
    <span className={styles.photoPosition} role="status">{index + 1} din {groupPhotos.length}</span>
  </div>;
}
