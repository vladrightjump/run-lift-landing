import { useSyncExternalStore, type ComponentProps } from 'react';
import styles from './BaraSticla.module.css';

const laDerulare = (anunta: () => void) => {
  window.addEventListener('scroll', anunta, { passive: true });
  return () => window.removeEventListener('scroll', anunta);
};

/**
 * Bara de sticlă, mereu sus. Când derulezi, pagina se pierde în umbră înainte să ajungă sub
 * ea, iar `data-strans` îi spune barei că se poate strânge.
 */
export const BaraSticla = ({ className, ...rest }: ComponentProps<'header'>) => {
  const strans = useSyncExternalStore(laDerulare, () => window.scrollY > 40, () => false);
  return <>
    <div aria-hidden="true" className={styles.umbra} data-strans={strans} />
    <header {...rest} className={className ? `${styles.bara} ${className}` : styles.bara} data-strans={strans} />
  </>;
};
