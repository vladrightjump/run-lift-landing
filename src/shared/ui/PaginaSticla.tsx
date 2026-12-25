import type { ComponentProps } from 'react';
import styles from './PaginaSticla.module.css';

type Props = {
  /** O pagină cu multe secțiuni primește încă două pete de lumină, ca să nu rămână goală la mijloc. */
  lunga?: boolean;
} & ComponentProps<'div'>;

/**
 * Fondul unei pagini de sticlă: lumina care plutește în spate și marginile. `data-forma` dă
 * componentelor comune forma lor de sticlă (vezi `tokens.css`). Conținutul stă într-un `cadru`.
 */
export const PaginaSticla = ({ lunga = false, className, children, ...rest }: Props) => (
  <div {...rest} data-forma="sticla" className={className ? `${styles.pagina} ${className}` : styles.pagina}>
    <div className={styles.lumina} aria-hidden="true"><span /><span /><span />{lunga && <><span /><span /></>}</div>
    {children}
  </div>
);
