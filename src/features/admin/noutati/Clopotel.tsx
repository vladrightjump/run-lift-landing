import { useState } from 'react';
import controlStyles from '../../../shared/ui/ControlStyles.module.css';
import { Icon } from '../../../shared/ui/Icon';
import { Suprapunere } from '../../../shared/ui/Suprapunere';
import { oraLocala } from '../../../shared/lib/formatare';
import type { EcranAdmin } from '../data/stareCurenta';
import { detaliulNoutatii, ecranulNoutatii, numeleZilei, peZile, titlulNoutatii } from './noutati';
import { semnDin, type useNoutati } from './useNoutati';
import styles from './Clopotel.module.css';

type Props = { noutati: ReturnType<typeof useNoutati>; onEcran: (ecran: EcranAdmin) => void };

/**
 * Clopoțelul din bara de sus: câte noutăți n-ai citit și lista ultimelor 14 zile. La închidere,
 * tot ce era în listă e citit. Până răspunde serverul prima dată, nu se vede.
 */
export const Clopotel = ({ noutati: { randuri, necitite, deschis, deschide, inchideLista }, onEcran }: Props) => {
  const [ancora, setAncora] = useState<HTMLButtonElement | null>(null);
  if (!randuri) return null;
  const cate = necitite.size;

  return (
    <>
      <button
        ref={setAncora}
        type="button"
        className={`${controlStyles['admin-buton-icon']} ${styles.clopotel}`}
        data-css="admin-clopotel"
        aria-label={cate ? `Noutăți, ${cate} necitite` : 'Noutăți'}
        aria-haspopup="dialog"
        aria-expanded={deschis}
        onClick={deschide}
      >
        <Icon nume="clopot" marime={22} />
        {cate > 0 && <span key={cate} className={styles.numar} data-css="admin-clopotel-numar">{cate > 99 ? '99+' : cate}</span>}
      </button>
      {deschis && (
        <Suprapunere tip="panou" titlu="Noutăți" ancora={ancora} onInchide={inchideLista}>
          {randuri.length === 0 && <p className={styles.gol}>Nimic nou în ultimele 14 zile.</p>}
          {peZile(randuri).map(({ zi, randuri: ale }) => (
            <section key={zi ?? 'cereri'} className={styles.zi}>
              <h3>{numeleZilei(zi)}</h3>
              <ul>
                {ale.map((n) => {
                  const nou = necitite.has(n.id);
                  const detaliu = detaliulNoutatii(n);
                  return (
                    <li key={n.id}>
                      <button type="button" className={styles.rand} data-nou={nou || undefined} onClick={() => { inchideLista(); onEcran(ecranulNoutatii(n)); }}>
                        <span className={styles.semn} aria-hidden="true">{semnDin(n)}</span>
                        <span className={styles.text}>
                          <strong>{titlulNoutatii(n)}</strong>
                          {detaliu && <span>{detaliu}</span>}
                        </span>
                        <span className={styles.cand}>
                          {n.la && <time dateTime={n.la}>{oraLocala(n.la)}</time>}
                          {nou && <span className={styles.nou}>Nou</span>}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </Suprapunere>
      )}
    </>
  );
};
