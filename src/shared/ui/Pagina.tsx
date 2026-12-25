import type { ComponentProps, CSSProperties } from 'react';
import { FOND, useBaraBrowserului } from '../lib/useBaraBrowserului';
import marginile from './Margini.module.css';
import styles from './Pagina.module.css';

/** Razele culoarelor, în unitățile desenului de 600×600; centrul e colțul din dreapta sus. */
const RAZE = [250, 325, 400, 475, 550];
const arc = (raza: number) => `M${600 - raza} 0A${raza} ${raza} 0 0 0 600 ${raza}`;

/**
 * Pagina în tema „linii": fondul, marginile și turnanta din colț. `data-forma` dă componentelor
 * comune paleta și forma lor (vezi `tokens.css`). Conținutul stă într-un `cadru`.
 */
export const Pagina = ({ className, children, ...rest }: ComponentProps<'div'>) => {
  useBaraBrowserului(FOND);
  return <div className={marginile.margini}>
    <div data-forma="linii" {...rest} className={className ? `${styles.pagina} ${className}` : styles.pagina}>
      <svg className={styles.turnanta} viewBox="0 0 600 600" aria-hidden="true">
        {RAZE.map((raza, i) => <path key={raza} d={arc(raza)} pathLength={1} style={{ '--i': i } as CSSProperties} />)}
        <path className={styles.alergator} d={arc(437)} pathLength={100} />
      </svg>
      {children}
    </div>
  </div>;
};
