import { rutaConfidentialitate } from '../route';
import styles from './LinkPolitica.module.css';

/**
 * Propoziția de sub butonul unui formular public care trimite date personale. Informează,
 * nu cere acord. Se deschide în alt tab, ca omul să nu piardă ce a scris.
 */
export const LinkPolitica = () => (
  <p className={styles.politica}>
    Vezi cum îți folosim datele în{' '}
    <a href={rutaConfidentialitate.path} target="_blank" rel="noopener">politica de confidențialitate</a>.
  </p>
);
