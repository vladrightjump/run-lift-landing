import { Icon } from '../../../../shared/ui/Icon';
import styles from './UltimaCopie.module.css';
import { PAGINA_COPIEI, candCopia, type StareCopie } from './copieBazei';

type Props = { stare: StareCopie | null; eroare: boolean; acum: number };

/** Un rând scurt lângă săptămână. O copie picată sau întârziată apare și în „De rezolvat”. */
export const UltimaCopie = ({ stare, eroare, acum }: Props) => {
  const text = eroare ? 'n-am putut verifica' : !stare ? 'se verifică…' : stare.la ? candCopia(stare.la, acum) : 'niciuna';
  const problema = stare !== null && stare.fel !== 'buna';
  return (
    <span className={styles.copie + (problema ? ' ' + styles.problema : '')} data-css="admin-copie">
      {stare && <Icon nume={problema ? 'atentie' : 'bifa'} marime={16} />}
      <span>
        Ultima copie a bazei: <a href={PAGINA_COPIEI} target="_blank" rel="noopener noreferrer">{text}</a>
      </span>
    </span>
  );
};
