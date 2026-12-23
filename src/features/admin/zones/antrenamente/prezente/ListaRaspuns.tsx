import sharedSala from '../SalaStyles.module.css';
import adminStyles from '../../../components/AdminStyles.module.css';
import styles from '../EcranPrezente.module.css';
import type { SalaDate, SalaMembru } from '../api';
import { raspunsul } from '../model';

/** Corectura de mână: „vine”, „nu vine” sau șterge răspunsul. */
export type Raspuns = 'yes' | 'no' | 'clear';

type PropsLista = {
  titlu: string;
  /** Ziua antrenamentului, în etichetele accesibile: aceleași nume apar și la antrenamentele trecute. */
  zi: string;
  membri: SalaMembru[];
  gol: string;
  sesiune: string;
  date: SalaDate;
  ocupat: boolean;
  onMarcheaza: (sesiune: string, m: SalaMembru, r: Raspuns) => void;
};

/** O coloană de nume, fiecare cu corectura de mână lângă el (R6). */
export const ListaRaspuns = ({ titlu, zi, membri, gol, sesiune, date, ocupat, onMarcheaza }: PropsLista) => (
  <div className={styles['admin-sala-coloana']} data-css="admin-sala-coloana">
    <h3 className={styles['admin-sala-coloana-titlu']} data-css="admin-sala-coloana-titlu">
      {titlu} <span className={adminStyles['admin-tab-contor']} data-css="admin-tab-contor">{membri.length}</span>
    </h3>
    {membri.length === 0 ? (
      <p className={adminStyles['admin-config-hint']} data-css="admin-config-hint">{gol}</p>
    ) : (
      <ul className={sharedSala['admin-sala-lista']} data-css="admin-sala-lista">
        {membri.map((m) => (
          <RandMembru key={m.id} membru={m} zi={zi} sesiune={sesiune} date={date} ocupat={ocupat} onMarcheaza={onMarcheaza} />
        ))}
      </ul>
    )}
  </div>
);

type PropsRand = {
  membru: SalaMembru;
  zi: string;
  sesiune: string;
  date: SalaDate;
  ocupat: boolean;
  onMarcheaza: (sesiune: string, m: SalaMembru, r: Raspuns) => void;
};

const RandMembru = ({ membru: m, zi, sesiune, date, ocupat, onMarcheaza }: PropsRand) => {
  const r = raspunsul(date, sesiune, m.id);
  return (
    <li className={sharedSala['admin-sala-rand']} data-css="admin-sala-rand">
      <span className={sharedSala['admin-sala-nume']} data-css="admin-sala-nume">{m.full_name}</span>
      <span className={styles['admin-sala-marcaj']} data-css="admin-sala-marcaj" role="group" aria-label={`Prezența lui ${m.full_name}, ${zi}`}>
        <button
          type="button"
          className={`${styles['admin-sala-buton']}${r === 'yes' ? ' activ' : ''}`} data-css="admin-sala-buton"
          aria-pressed={r === 'yes'}
          disabled={ocupat || r === 'yes'}
          onClick={() => onMarcheaza(sesiune, m, 'yes')}
        >
          Vine
        </button>
        <button
          type="button"
          className={`${styles['admin-sala-buton']}${r === 'no' ? ' activ' : ''}`} data-css="admin-sala-buton"
          aria-pressed={r === 'no'}
          disabled={ocupat || r === 'no'}
          onClick={() => onMarcheaza(sesiune, m, 'no')}
        >
          Nu
        </button>
        {r !== null && (
          <button
            type="button"
            className={styles['admin-sala-buton']} data-css="admin-sala-buton"
            disabled={ocupat}
            aria-label={`Șterge răspunsul lui ${m.full_name}, ${zi}`}
            onClick={() => onMarcheaza(sesiune, m, 'clear')}
          >
            ×
          </button>
        )}
      </span>
    </li>
  );
};
