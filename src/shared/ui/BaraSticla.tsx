import { useSyncExternalStore, type ComponentProps } from 'react';
import styles from './BaraSticla.module.css';

const laDerulare = (anunta: () => void) => {
  window.addEventListener('scroll', anunta, { passive: true });
  return () => window.removeEventListener('scroll', anunta);
};

/** Bara de sus a paginii. `data-strans` îi spune că s-a derulat, deci primește umbră și se poate strânge. */
export const BaraSticla = ({ className, ...rest }: ComponentProps<'header'>) => {
  const strans = useSyncExternalStore(laDerulare, () => window.scrollY > 40, () => false);
  return <header {...rest} className={className ? `${styles.bara} ${className}` : styles.bara} data-strans={strans} />;
};
