import styles from './EcranAcum.module.css';
import { useId } from 'react';
import { Card } from '../../../../shared/ui/Card';
import { Icon } from '../../../../shared/ui/Icon';
import type { FiltruUrmatorul } from '../antrenamente';
import { ziLunga, type CardAntrenament } from './acum';
import { useNumarAnimat } from './useNumarAnimat';

/** O cifră care se derulează când se schimbă, cu un mic salt la fiecare valoare nouă. */
const Cifra = ({ valoare, atentie }: { valoare: number; atentie?: boolean }) => {
  const afisat = useNumarAnimat(valoare);
  return (
    <b
      key={valoare}
      className={
        styles['admin-cifra'] + ' ' + styles['admin-salt'] + (atentie ? ' ' + styles['admin-cifra--atentie'] : '')
      }
      data-css={`admin-cifra admin-salt${atentie ? ' admin-cifra--atentie' : ''}`}
    >
      {afisat}
    </b>
  );
};

/** Următorul antrenament: ce s-a răspuns la sondaj sau de ce nu e niciunul. */
export const CardulAntrenamentului = ({
  card,
  eroare,
  onFiltru,
  onSetari,
}: {
  card: CardAntrenament | null;
  /** Cererea a picat și n-avem nimic de arătat. */
  eroare: boolean;
  onFiltru: (f: FiltruUrmatorul) => void;
  onSetari: () => void;
}) => {
  const idTitlu = useId();
  if (!card && eroare) {
    // Un schelet care nu se mai termină s-ar citi ca „încă se încarcă" (R35).
    return (
      <Card as="section" className={styles['admin-acum-card']} data-css={"admin-acum-card"} aria-labelledby={idTitlu}>
        <h2 className={styles['admin-acum-titlu']} data-css={"admin-acum-titlu"} id={idTitlu}>
          Antrenamentul următor
        </h2>
        <p className={styles['admin-acum-card-text']} data-css={"admin-acum-card-text"} role="status">
          Nu s-au putut încărca datele grupului. Se reîncearcă singur în câteva secunde.
        </p>
      </Card>
    );
  }
  if (!card) {
    return (
      <Card as="section" className={styles['admin-acum-card']} data-css={"admin-acum-card"} aria-busy="true" aria-label="Antrenamentul următor">
        <div className={styles['admin-schelet'] + ' ' + styles['admin-schelet--rand']} data-css={"admin-schelet admin-schelet--rand"} />
        <div className={styles['admin-schelet'] + ' ' + styles['admin-schelet--bloc']} data-css={"admin-schelet admin-schelet--bloc"} />
      </Card>
    );
  }
  if (card.stare === 'oprit' || card.stare === 'fara-orar') {
    const [titlu, detaliu] =
      card.stare === 'oprit'
        ? ['Botul e oprit', 'Sondajele programate nu pleacă până nu-l pornești.']
        : ['Niciun sondaj programat', 'Alege zilele sondajului în Setări bot.'];
    return (
      <Card as="section" className={styles['admin-acum-card']} data-css={"admin-acum-card"} aria-labelledby={idTitlu}>
        <h2 className={styles['admin-acum-titlu']} data-css={"admin-acum-titlu"} id={idTitlu}>
          {titlu}
        </h2>
        <p className={styles['admin-acum-card-text']} data-css={"admin-acum-card-text"}>{detaliu}</p>
        <button type="button" className={styles['admin-link']} data-css={"admin-link"} onClick={onSetari}>
          Setări bot <Icon nume="dreapta" marime={16} />
        </button>
      </Card>
    );
  }
  const titlu = `${ziLunga(card.data)}, ${card.ora}`;
  if (card.stare === 'asteapta-sondajul') {
    return (
      <Card as="section" className={styles['admin-acum-card']} data-css={"admin-acum-card"} aria-labelledby={idTitlu}>
        <h2 className={styles['admin-acum-titlu']} data-css={"admin-acum-titlu"} id={idTitlu}>
          {titlu}
        </h2>
        {/* R37: încă nu e întrebat nimeni, deci nimeni nu e „fără răspuns". */}
        <p className={styles['admin-acum-card-text']} data-css={"admin-acum-card-text"}>{card.fraza}</p>
        {card.loc && (
          <p className={styles['admin-acum-card-loc']} data-css={"admin-acum-card-loc"}>
            <Icon nume="loc" marime={16} /> {card.loc}
          </p>
        )}
      </Card>
    );
  }
  const total = card.vin + card.nu + card.fara || 1;
  return (
    <Card as="section" className={styles['admin-acum-card']} data-css={"admin-acum-card"} aria-labelledby={idTitlu}>
      <h2 className={styles['admin-acum-titlu']} data-css={"admin-acum-titlu"} id={idTitlu}>
        {titlu} · după sondaj
      </h2>
      <div
        className={styles['admin-raport']} data-css={"admin-raport"}
        role="img"
        aria-label={`${card.vin} vin, ${card.nu} nu pot, ${card.fara} fără răspuns`}
      >
        <span className={styles['admin-raport-vin']} data-css={"admin-raport-vin"} style={{ flexGrow: card.vin / total }} />
        <span className={styles['admin-raport-nu']} data-css={"admin-raport-nu"} style={{ flexGrow: card.nu / total }} />
        <span className={styles['admin-raport-fara']} data-css={"admin-raport-fara"} style={{ flexGrow: card.fara / total }} />
      </div>
      <div className={styles['admin-cifre-antr']} data-css={"admin-cifre-antr"}>
        <button type="button" className={styles['admin-cifra-buton']} data-css={"admin-cifra-buton"} onClick={() => onFiltru('vin')}>
          <Cifra valoare={card.vin} />
          <span>vin</span>
        </button>
        <button type="button" className={styles['admin-cifra-buton']} data-css={"admin-cifra-buton"} onClick={() => onFiltru('nu')}>
          <Cifra valoare={card.nu} />
          <span>nu pot</span>
        </button>
        <button type="button" className={styles['admin-cifra-buton']} data-css={"admin-cifra-buton"} onClick={() => onFiltru('fara')}>
          <Cifra valoare={card.fara} atentie={card.fara > 0} />
          <span>fără răspuns</span>
        </button>
      </div>
      <button type="button" className={styles['admin-link']} data-css={"admin-link"} onClick={() => onFiltru('fara')}>
        Cine n-a răspuns <Icon nume="dreapta" marime={16} />
      </button>
    </Card>
  );
};
