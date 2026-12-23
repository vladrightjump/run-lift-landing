import sharedSala from '../SalaStyles.module.css';
import adminStyles from '../../../components/AdminStyles.module.css';
import styles from '../EcranPrezente.module.css';
import type { SalaAntrenament, SalaDate, SalaMembru } from '../api';
import { cineVine, deMarcatDeMana } from '../model';
import { dataLunga } from '../sondaj';
import { ListaRaspuns, type Raspuns } from './ListaRaspuns';
import { MarcheazaDeMana } from './MarcheazaDeMana';

type PropsTrecut = {
  date: SalaDate;
  antrenament: SalaAntrenament;
  ocupat: boolean;
  onMarcheaza: (sesiune: string, m: SalaMembru, r: Raspuns) => void;
};

/** Un antrenament trecut, strâns; deschis, aceleași liste și aceleași corecturi (R7). */
export const AntrenamentTrecut = ({ date, antrenament: a, ocupat, onMarcheaza }: PropsTrecut) => {
  const c = cineVine(date, a.id);
  return (
    <details className={styles['admin-sala-trecut']} data-css="admin-sala-trecut">
      <summary>
        <span className={sharedSala['admin-sala-nume']} data-css="admin-sala-nume">{dataLunga(a.session_date)}</span>
        <span className={adminStyles['admin-config-hint']} data-css="admin-config-hint">
          {c.vin.length} au venit · {c.nuVin.length} nu
        </span>
      </summary>
      <div className={sharedSala['admin-sala-coloane']} data-css="admin-sala-coloane">
        <ListaRaspuns zi={dataLunga(a.session_date)} titlu="Au venit" membri={c.vin} gol="Nimeni." sesiune={a.id} date={date} ocupat={ocupat} onMarcheaza={onMarcheaza} />
        <ListaRaspuns zi={dataLunga(a.session_date)} titlu="N-au venit" membri={c.nuVin} gol="Nimeni." sesiune={a.id} date={date} ocupat={ocupat} onMarcheaza={onMarcheaza} />
        <ListaRaspuns
          zi={dataLunga(a.session_date)}
          titlu="Fără răspuns"
          membri={c.nuAuRaspuns}
          gol="Au răspuns toți."
          sesiune={a.id}
          date={date}
          ocupat={ocupat}
          onMarcheaza={onMarcheaza}
        />
      </div>
      <MarcheazaDeMana
        membri={deMarcatDeMana(date, a.id)}
        sesiune={a.id}
        buton="Marchează că a venit"
        ocupat={ocupat}
        onMarcheaza={onMarcheaza}
      />
    </details>
  );
};
