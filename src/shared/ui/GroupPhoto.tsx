import type { CSSProperties } from 'react';
import { photoSource, type PhotoCrop } from '../content/groupHome';
import styles from './GroupPhoto.module.css';

export function GroupPhoto({ id, alt, crop, thumb, eager }: { id: string; alt: string; crop: PhotoCrop; thumb?: boolean; eager?: boolean }) {
  const position = { '--crop-x': crop.x + '%', '--crop-y': crop.y + '%', '--crop-zoom': crop.zoom / 100 } as CSSProperties;
  return <img className={styles.photo} src={photoSource(id, thumb ? 'thumbs' : '')} alt={alt} style={position}
    loading={eager ? 'eager' : 'lazy'} decoding="async" />;
}
