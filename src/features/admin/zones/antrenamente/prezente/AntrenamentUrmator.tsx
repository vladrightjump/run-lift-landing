import sharedSala from '../SalaStyles.module.css';
import adminStyles from '../../../components/AdminStyles.module.css';
import styles from '../EcranPrezente.module.css';
import { Button } from '../../../../../shared/ui/Button';
import { useNow } from '../../../../../shared/lib/useNow';
import type { SalaAntrenament, SalaDate, SalaMembru } from '../api';
import type { FiltruUrmatorul } from '../filtruUrmatorul';
import { cineVine, deMarcatDeMana, zileAnulate } from '../model';
import { dataLunga, frazaSondaj, urmatorulSondaj } from '../sondaj';
import { ListaRaspuns, type Raspuns } from './ListaRaspuns';
import { MarcheazaDeMana } from './MarcheazaDeMana';

const FILTRE: [FiltruUrmatorul, string][] = [
  ['toti', 'Toți'],
  ['vin', 'Vin'],
  ['nu', 'Nu vin'],
  ['fara', 'Fără răspuns'],
];

type PropsUrmator = {
  date: SalaDate;
  antrenament: SalaAntrenament;
  filtru: FiltruUrmatorul;
  onFiltru: (filtru: FiltruUrmatorul) => void;
  ocupat: boolean;
  onMarcheaza: (sesiune: string, m: SalaMembru, r: Raspuns) => void;
  onAnuleaza: () => void;
};

/** Cine vine la antrenamentul următor: cifrele mari, apoi numele, cu corectura lângă fiecare. */
export const AntrenamentUrmator = ({ date, antrenament: a, filtru, onFiltru, ocupat, onMarcheaza, onAnuleaza }: PropsUrmator) => {
  const acum = useNow(30_000);
  const c = cineVine(date, a.id);
  const arata = (lista: FiltruUrmatorul) => filtru === 'toti' || filtru === lista;
  const sondaj = a.poll_sent
    ? 'Sondajul a plecat în grup.'
    : (() => {
        const s = urmatorulSondaj(date.config?.poll_days, date.config?.poll_time, new Date(acum), zileAnulate(date));
        return s && s.antrenament === a.session_date ? frazaSondaj(s) : 'Sondajul n-a plecat încă.';
      })();

  return (
    <section className={styles['admin-sala-urmator']} data-css="admin-sala-urmator" aria-labelledby="sala-urmator">
      <p className={styles['admin-saptamanal-eticheta']} data-css="admin-saptamanal-eticheta">Antrenamentul următor</p>
      <h2 id="sala-urmator" className={sharedSala['admin-sala-zi']} data-css="admin-sala-zi">
        {dataLunga(a.session_date)}
      </h2>
      <p className={sharedSala['admin-sala-cand']} data-css="admin-sala-cand">
        {a.starts_at} · {a.location} · {sondaj}
      </p>

      <dl className={sharedSala['admin-sala-cifre']} data-css="admin-sala-cifre">
        <div className={sharedSala['admin-sala-cifra'] + ' ' + sharedSala['admin-sala-cifra--vin']} data-css="admin-sala-cifra admin-sala-cifra--vin">
          <dt>vin</dt>
          <dd>{c.vin.length}</dd>
        </div>
        <div className={sharedSala['admin-sala-cifra']} data-css="admin-sala-cifra">
          <dt>nu vin</dt>
          <dd>{c.nuVin.length}</dd>
        </div>
        <div className={sharedSala['admin-sala-cifra']} data-css="admin-sala-cifra">
          <dt>n-au răspuns</dt>
          <dd>{c.nuAuRaspuns.length}</dd>
        </div>
      </dl>

      <div className={adminStyles['admin-cs-comutator']} data-css="admin-cs-comutator" role="group" aria-label="Filtrează răspunsurile">
        {FILTRE.map(([cheie, eticheta]) => (
          <button
            key={cheie}
            type="button"
            className={`${sharedSala['admin-sala-filtru']}${filtru === cheie ? ' activ' : ''}`} data-css="admin-sala-filtru"
            aria-pressed={filtru === cheie}
            onClick={() => onFiltru(cheie)}
          >
            {eticheta}
          </button>
        ))}
      </div>

      <div className={sharedSala['admin-sala-coloane']} data-css="admin-sala-coloane">
        {arata('vin') && (
          <ListaRaspuns zi={dataLunga(a.session_date)} titlu="Vin" membri={c.vin} gol="Nimeni încă." sesiune={a.id} date={date} ocupat={ocupat} onMarcheaza={onMarcheaza} />
        )}
        {arata('nu') && (
          <ListaRaspuns zi={dataLunga(a.session_date)} titlu="Nu vin" membri={c.nuVin} gol="Nimeni." sesiune={a.id} date={date} ocupat={ocupat} onMarcheaza={onMarcheaza} />
        )}
        {arata('fara') && (
          <ListaRaspuns
            zi={dataLunga(a.session_date)}
            titlu="N-au răspuns"
            membri={c.nuAuRaspuns}
            gol="Au răspuns toți."
            sesiune={a.id}
            date={date}
            ocupat={ocupat}
            onMarcheaza={onMarcheaza}
          />
        )}
      </div>
      <MarcheazaDeMana
        membri={deMarcatDeMana(date, a.id)}
        sesiune={a.id}
        buton="Marchează că vine"
        ocupat={ocupat}
        onMarcheaza={onMarcheaza}
      />

      <div className={adminStyles['admin-table-actions']} data-css="admin-table-actions">
        <Button compact variant="ghost" data-css="admin-btn-ghost" disabled={ocupat} onClick={onAnuleaza}>
          Anulează antrenamentul
        </Button>
      </div>
    </section>
  );
};

/** Fără antrenament creat: botul îl creează când trimite sondajul. */
export const FaraAntrenament = ({ date }: { date: SalaDate }) => {
  const acum = useNow(30_000);
  const s = urmatorulSondaj(date.config?.poll_days, date.config?.poll_time, new Date(acum), zileAnulate(date));
  return (
    <section className={styles['admin-sala-urmator']} data-css="admin-sala-urmator" aria-labelledby="sala-urmator">
      <p className={styles['admin-saptamanal-eticheta']} data-css="admin-saptamanal-eticheta">Antrenamentul următor</p>
      <h2 id="sala-urmator" className={sharedSala['admin-sala-zi']} data-css="admin-sala-zi">
        {s ? dataLunga(s.antrenament) : 'Niciun sondaj programat'}
      </h2>
      <p className={sharedSala['admin-sala-cand']} data-css="admin-sala-cand">
        {date.config?.enabled === false
          ? 'Botul e oprit, deci sondajele programate nu pleacă.'
          : s
            ? `${frazaSondaj(s)} Lista apare aici pe măsură ce votează lumea.`
            : 'Alege zilele sondajului în „Botul de Telegram".'}
      </p>
    </section>
  );
};
