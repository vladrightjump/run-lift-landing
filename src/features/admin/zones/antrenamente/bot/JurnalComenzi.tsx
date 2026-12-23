import sharedSala from '../SalaStyles.module.css';
import adminStyles from '../../../components/AdminStyles.module.css';
import { ziLunaOra } from '../../../../../shared/lib/formatare';
import type { SalaDate } from '../api';
import { ETICHETE_COMENZI, ETICHETE_STARE_COMANDA } from '../configBot';
import { dataLunga } from '../sondaj';
import { StareComanda } from '../StareComanda';

/** Ultimele comenzi către bot, cu cine le-a dat și ce s-a întâmplat cu ele. */
export const JurnalComenzi = ({ comenzi }: { comenzi: SalaDate['comenzi'] }) => (
  <section className={adminStyles['admin-config-grup']} data-css="admin-config-grup" aria-labelledby="bot-jurnal">
    <h3 id="bot-jurnal">Ultimele comenzi</h3>
    {comenzi.length === 0 ? (
      <p className={adminStyles['admin-config-hint']} data-css="admin-config-hint">Nicio comandă încă.</p>
    ) : (
      <ul className={sharedSala['admin-sala-lista']} data-css="admin-sala-lista">
        {comenzi.map((c) => (
          <li key={c.id} className={sharedSala['admin-sala-rand']} data-css="admin-sala-rand">
            <span className={sharedSala['admin-sala-nume']} data-css="admin-sala-nume">
              {ETICHETE_COMENZI[c.action]}
              {c.data ? ` — ${dataLunga(c.data)}` : ''}
            </span>
            <span className={sharedSala['admin-sala-detaliu']} data-css="admin-sala-detaliu">
              {ziLunaOra(c.created_at)}
              {c.organizator ? ` · ${c.sursa === 'telegram' ? 'din Telegram, ' : ''}${c.organizator}` : ''}
            </span>
            <StareComanda comanda={c}>
              {ETICHETE_STARE_COMANDA[c.status]}
              {c.status === 'failed' && c.result ? `: ${c.result}` : ''}
            </StareComanda>
          </li>
        ))}
      </ul>
    )}
  </section>
);
