import sharedSala from './SalaStyles.module.css';
import adminRoot from '../../components/RadacinaAdmin.module.css';
import styles from './EcranMembri.module.css';
import { useCallback, useState } from 'react';
import { useAdminResource } from '../../data/useAdminResource';
import type { SalaMembru } from './api';
import { incarcaProfilTelegram } from './feedbackApi';
import { dataScurta } from './sondaj';

type PropsCont = {
  telegramId: number;
  nume: string;
  utilizator: string | null;
  /** Membrii care încă n-au cont legat — singurii de care se poate lega. */
  membri: SalaMembru[];
  ocupat: boolean;
  onLeaga: (m: SalaMembru) => void;
  onMembruNou: (nume: string) => void;
};

/** Un cont intrat în grup pe care botul nu-l știe: se leagă de un membru sau devine unul nou. */
export const ContNelegat = ({ telegramId, nume, utilizator, membri, ocupat, onLeaga, onMembruNou }: PropsCont) => {
  const [ales, setAles] = useState('');
  const [deschis, setDeschis] = useState(false);
  const incarca = useCallback(async (token: string, signal: AbortSignal) => ({
    profil: await incarcaProfilTelegram(token, telegramId, signal),
  }), [telegramId]);
  const { date, eroare, reincarca } = useAdminResource(incarca, null, {
    queryKey: ['antrenamente', 'profil-telegram', telegramId], enabled: deschis,
  });
  const profil = date?.profil === 'migrare_lipsa' ? null : date?.profil;
  const numeConfirmat = profil?.full_name?.trim();
  const membru = membri.find((m) => m.id === ales);
  const sugestii = numeConfirmat ? membri.filter((m) =>
    m.full_name.trim().replace(/\s+/g, ' ').localeCompare(numeConfirmat, 'ro', { sensitivity: 'accent' }) === 0) : [];
  const idDetaliu = 'sala-telegram-' + telegramId;
  const idProfil = 'sala-profil-telegram-' + telegramId;
  return (
    <li className={sharedSala['admin-sala-rand'] + ' ' + styles['admin-sala-cont']} data-css="admin-sala-rand admin-sala-cont">
      <span className={sharedSala['admin-sala-nume']} data-css="admin-sala-nume">
        {numeConfirmat || nume}
        {utilizator && <span className={sharedSala['admin-sala-detaliu']} data-css="admin-sala-detaliu"> @{utilizator}</span>}
        <span id={idDetaliu} className={sharedSala['admin-sala-detaliu']} data-css="admin-sala-detaliu"> ID Telegram {telegramId}</span>
      </span>
      <span className={sharedSala['admin-sala-actiuni']} data-css="admin-sala-actiuni">
        <button type="button" className={adminRoot['admin-btn-ghost']} data-css="admin-btn-ghost"
          aria-expanded={deschis} aria-controls={idProfil} onClick={() => setDeschis((curent) => !curent)}>
          Profil Telegram
        </button>
        <select
          aria-label={`Membrul de care se leagă contul lui ${numeConfirmat || nume}`}
          aria-describedby={idDetaliu}
          value={ales}
          onChange={(e) => setAles(e.target.value)}
        >
          <option value="">Alege membrul…</option>
          {membri.map((m) => (
            <option key={m.id} value={m.id}>
              {m.full_name}
            </option>
          ))}
        </select>
        <button
          type="button"
          className={adminRoot['admin-btn-ghost']} data-css="admin-btn-ghost"
          disabled={ocupat || !membru}
          onClick={() => membru && onLeaga(membru)}
        >
          Leagă
        </button>
        <button type="button" className={adminRoot['admin-btn-ghost']} data-css="admin-btn-ghost" disabled={ocupat}
          onClick={() => onMembruNou(numeConfirmat || nume)}>
          Membru nou
        </button>
      </span>
      <div id={idProfil} className={styles['admin-sala-profil-telegram']} hidden={!deschis}>
        {profil ? (
          <>
            <p>Nume complet <strong>{numeConfirmat || '—'}</strong></p>
            <p>Obiectiv de antrenament <strong>{profil.training_goal ?? '—'}</strong></p>
            <p>Data nașterii {profil.birth_date
              ? <time dateTime={profil.birth_date}>{dataScurta(profil.birth_date)} {profil.birth_date.slice(0, 4)}</time> : '—'}</p>
            {sugestii.length === 1 && (
              <button type="button" className={adminRoot['admin-btn-ghost']} data-css="admin-btn-ghost"
                onClick={() => setAles(sugestii[0].id)}>
                Selectează fișa lui {sugestii[0].full_name}
              </button>
            )}
          </>
        ) : (
          <p role="status">{eroare ? 'Profilul nu s-a putut încărca.' : !date ? 'Se încarcă profilul…'
            : date.profil === 'migrare_lipsa' ? 'Profilurile Telegram vor fi disponibile după actualizarea bazei de date.'
              : 'Membrul nu a completat încă profilul în Telegram.'}</p>
        )}
        {eroare && (
          <button type="button" className={adminRoot['admin-btn-ghost']} data-css="admin-btn-ghost"
            onClick={() => void reincarca()}>Încearcă din nou</button>
        )}
      </div>
    </li>
  );
};
