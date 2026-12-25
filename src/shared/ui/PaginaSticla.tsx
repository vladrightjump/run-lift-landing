import type { ComponentProps } from 'react';
import styles from './PaginaSticla.module.css';

/** Fondul unei pagini de sticlă: lumina care plutește în spate și marginile. Conținutul stă într-un `cadru`. */
export const PaginaSticla = ({ className, children, ...rest }: ComponentProps<'div'>) => (
  <div {...rest} className={className ? `${styles.pagina} ${className}` : styles.pagina}>
    <div className={styles.lumina} aria-hidden="true"><span /><span /><span /></div>
    {children}
  </div>
);
