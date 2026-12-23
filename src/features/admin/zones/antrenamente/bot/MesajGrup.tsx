import sharedSala from '../SalaStyles.module.css';
import adminStyles from '../../../components/AdminStyles.module.css';
import styles from '../EcranBot.module.css';
import { useState } from 'react';
import { Dialog } from '../../../../../shared/ui/Dialog';
import { Button } from '../../../../../shared/ui/Button';
import type { SalaMembru } from '../api';
import { buildCustomMessageHtml } from '../mesaj';

type PropsMesaj = {
  membri: SalaMembru[];
  ocupat: boolean;
  onTrimite: (html: string) => Promise<boolean>;
};

/** Un mesaj liber în grup, cu mențiuni (R13). Limita Telegram se verifică înainte. */
export const MesajGrup = ({ membri, ocupat, onTrimite }: PropsMesaj) => {
  const [text, setText] = useState('');
  const [mentiuni, setMentiuni] = useState<SalaMembru[]>([]);
  const [confirmare, setConfirmare] = useState(false);
  const deMentionat = membri.filter((m) => m.status === 'active' && (m.telegram_user_id != null || m.telegram_username));

  const html = buildCustomMessageHtml(
    text,
    mentiuni.map((m) => ({ fullName: m.full_name, telegramUserId: m.telegram_user_id, telegramUsername: m.telegram_username }))
  );
  const preaLung = html.length > 4096;

  return (
    <section className={adminStyles['admin-config-grup']} data-css="admin-config-grup" aria-labelledby="bot-mesaj">
      <h3 id="bot-mesaj">Mesaj în grup</h3>
      <p className={adminStyles['admin-config-hint']} data-css="admin-config-hint">
        Alege un membru din listă ca să-l pomenești: în text apare „@Nume", iar în Telegram devine o
        mențiune care îl anunță.
      </p>
      {/* Blocate cât pleacă o scriere: după trimitere, textul se golește, deci ce
          s-ar scrie între timp s-ar pierde. */}
      <textarea
        aria-label="Textul mesajului"
        rows={4}
        value={text}
        disabled={ocupat}
        onChange={(e) => setText(e.target.value)}
      />
      <div className={sharedSala['admin-sala-filtre']} data-css="admin-sala-filtre">
        <select
          aria-label="Pomenește un membru"
          value=""
          disabled={ocupat}
          onChange={(e) => {
            const m = deMentionat.find((x) => x.id === e.target.value);
            if (!m) return;
            setText((t) => `${t}${t && !t.endsWith(' ') ? ' ' : ''}@${m.full_name} `);
            setMentiuni((v) => (v.some((x) => x.id === m.id) ? v : [...v, m]));
          }}
        >
          <option value="">Pomenește pe cineva…</option>
          {deMentionat.map((m) => (
            <option key={m.id} value={m.id}>
              {m.full_name}
            </option>
          ))}
        </select>
        <Button compact data-css="admin-btn-accent"
          disabled={ocupat || text.trim() === '' || preaLung}
          onClick={() => setConfirmare(true)}
        >
          Trimite în grup
        </Button>
      </div>
      {preaLung && <p className={sharedSala['admin-sala-motiv']} data-css="admin-sala-motiv">Mesajul trece de limita Telegram. Scurtează-l sau scoate câteva mențiuni.</p>}

      {confirmare && (
        <Dialog titlu="Trimiți mesajul în grup?" rol="alertdialog" onInchide={() => setConfirmare(false)}>
          <p className={styles['admin-sala-citat']} data-css="admin-sala-citat">{text.trim()}</p>
          <div className={adminStyles['admin-table-actions']} data-css="admin-table-actions">
            <Button compact variant="ghost" data-css="admin-btn-ghost" onClick={() => setConfirmare(false)}>
              Nu trimite
            </Button>
            <Button compact data-css="admin-btn-accent"
              onClick={() => {
                setConfirmare(false);
                void onTrimite(html).then((ok) => {
                  if (ok) {
                    setText('');
                    setMentiuni([]);
                  }
                });
              }}
            >
              Trimite
            </Button>
          </div>
        </Dialog>
      )}
    </section>
  );
};
