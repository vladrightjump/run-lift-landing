import styles from '../styles/CardSaptamana.module.css';
import { continutSaptamana, FAZE_SAPTAMANA } from '../data/continutSaptamana';

/**
 * O săptămână din program, așa cum o vede vizitatorul.
 *
 * Aceeași componentă randează pagina `/antrenament` și previzualizarea din
 * editorul adminului, deci ce vede organizatorul înainte de „Publică" e chiar
 * cardul public. Nivelul titlurilor urmează ierarhia paginii gazdă.
 */
export const CardSaptamana = ({
  numar,
  titlu,
  corp,
  nivelTitlu = 'h2',
  className,
}: {
  numar: number | string;
  titlu: string;
  corp: string;
  nivelTitlu?: 'h2' | 'h3';
  /** Clasa locului în care stă cardul (editorul adminului îi schimbă lățimea). */
  className?: string;
}) => {
  const Titlu = nivelTitlu;
  const TitluFaza = nivelTitlu === 'h2' ? 'h3' : 'h4';
  const continut = continutSaptamana(corp);
  const faze = FAZE_SAPTAMANA.filter(({ cheie }) =>
    continut.mod === 'faze' && cheie !== 'notite' && continut.faze[cheie]
  );
  return (
    <article className={className ? `${styles.card} ${className}` : styles.card} data-tema="public" data-structurat={continut.mod === 'faze' || undefined}>
      <div className={styles.interior}>
        <p className={styles.eticheta}>Săptămâna {numar}</p>
        <Titlu className={styles.titlu}>{titlu}</Titlu>
        {continut.mod === 'text' ? (
          <p className={styles.corp}>{corp}</p>
        ) : (
          <>
            {faze.length > 0 && (
              <ol className={styles.faze} aria-label="Fazele antrenamentului">
                {faze.map(({ cheie, eticheta }, index) => (
                  <li key={cheie} className={styles.faza}>
                    <span className={styles.pas} aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>
                    <div className={styles['continut-faza']}>
                      <TitluFaza>{eticheta}</TitluFaza>
                      <p className={styles.corp}>{continut.faze[cheie]}</p>
                    </div>
                  </li>
                ))}
              </ol>
            )}
            {continut.faze.notite && (
              <div className={styles.notite}>
                <TitluFaza>Notițe</TitluFaza>
                <p className={styles.corp}>{continut.faze.notite}</p>
              </div>
            )}
          </>
        )}
      </div>
    </article>
  );
};
