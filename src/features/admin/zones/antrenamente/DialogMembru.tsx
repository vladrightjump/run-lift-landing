import sharedSala from './SalaStyles.module.css';
import adminStyles from '../../components/AdminStyles.module.css';
import adminRoot from '../../components/RadacinaAdmin.module.css';
import styles from './EcranMembri.module.css';
import { useState } from 'react';
import { Dialog } from '../../../../shared/ui/Dialog';
import type { DateMembru, SalaMembru } from './api';

type PropsMembru = {
  membru: SalaMembru;
  ocupat: boolean;
  onInchide: () => void;
  onSalveaza: (d: DateMembru) => void;
};

/** Editarea unui membru: numele, contul de Telegram, starea și statutul de admin. */
export const DialogMembru = ({ membru: m, ocupat, onInchide, onSalveaza }: PropsMembru) => {
  const [nume, setNume] = useState(m.full_name);
  const [tgId, setTgId] = useState(m.telegram_user_id == null ? '' : String(m.telegram_user_id));
  const [tgUser, setTgUser] = useState(m.telegram_username ?? '');
  const [stare, setStare] = useState<SalaMembru['status']>(m.status);
  const [admin, setAdmin] = useState(m.is_admin);

  const idValid = tgId.trim() === '' || /^\d{3,15}$/.test(tgId.trim());
  const userValid = /^@?[A-Za-z0-9_]{0,40}$/.test(tgUser.trim());
  const numeValid = nume.replace(/\s+/g, ' ').trim().length >= 2;
  const valid = idValid && userValid && numeValid;

  return (
    <Dialog titlu={`Editează: ${m.full_name}`} onInchide={onInchide}>
      <form
        className={styles['admin-sala-formular']} data-css="admin-sala-formular"
        onSubmit={(e) => {
          e.preventDefault();
          if (!valid) return;
          onSalveaza({
            nume,
            telegramId: tgId.trim() === '' ? null : Number(tgId.trim()),
            telegramUser: tgUser.trim() === '' ? null : tgUser.trim(),
            status: stare,
            admin,
          });
        }}
      >
        <label className={adminStyles['admin-config-eticheta']} data-css="admin-config-eticheta" htmlFor="sala-m-nume">
          Nume
        </label>
        <input id="sala-m-nume" type="text" value={nume} onChange={(e) => setNume(e.target.value)} />
        {!numeValid && <span className={sharedSala['admin-sala-motiv']} data-css="admin-sala-motiv">Cel puțin două litere.</span>}

        <label className={adminStyles['admin-config-eticheta']} data-css="admin-config-eticheta" htmlFor="sala-m-tgid">
          Id Telegram
        </label>
        <input
          id="sala-m-tgid"
          type="text"
          inputMode="numeric"
          value={tgId}
          onChange={(e) => setTgId(e.target.value)}
        />
        {!idValid && <span className={sharedSala['admin-sala-motiv']} data-css="admin-sala-motiv">Doar cifre (3–15).</span>}

        <label className={adminStyles['admin-config-eticheta']} data-css="admin-config-eticheta" htmlFor="sala-m-tguser">
          Utilizator Telegram
        </label>
        <input id="sala-m-tguser" type="text" value={tgUser} onChange={(e) => setTgUser(e.target.value)} />
        {!userValid && <span className={sharedSala['admin-sala-motiv']} data-css="admin-sala-motiv">Doar litere, cifre și „_”.</span>}

        <label className={adminStyles['admin-config-eticheta']} data-css="admin-config-eticheta" htmlFor="sala-m-stare">
          Stare
        </label>
        <select
          id="sala-m-stare"
          value={stare}
          onChange={(e) => setStare(e.target.value as SalaMembru['status'])}
        >
          <option value="active">Activ</option>
          <option value="paused">În pauză</option>
          <option value="cancelled">Ieșit</option>
        </select>

        <label className={sharedSala['admin-sala-bifa']} data-css="admin-sala-bifa">
          <input type="checkbox" checked={admin} onChange={(e) => setAdmin(e.target.checked)} /> Admin în grup
          (nu poate fi scos)
        </label>

        <div className={adminStyles['admin-table-actions']} data-css="admin-table-actions">
          <button type="button" className={adminRoot['admin-btn-ghost']} data-css="admin-btn-ghost" onClick={onInchide}>
            Renunță
          </button>
          <button
            type="submit"
            className={adminStyles['admin-btn-accent']} data-css="admin-btn-accent"
            disabled={ocupat || !valid}
          >
            Salvează
          </button>
        </div>
      </form>
    </Dialog>
  );
};
