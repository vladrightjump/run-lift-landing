import sharedSala from '../SalaStyles.module.css';
import adminStyles from '../../../components/AdminStyles.module.css';
import styles from '../EcranBot.module.css';
import type { SalaConfig } from '../api';
import { PrevizualizareSondaj } from '../PrevizualizareSondaj';
import { Camp, ZileSaptamana } from './Campuri';

type Props = {
  forma: SalaConfig;
  schimba: <K extends keyof SalaConfig>(cheie: K, valoare: SalaConfig[K]) => void;
  /** Ziua din previzualizarea sondajului. */
  exempluData: string;
  /** Membrii activi din grup și câți dintre ei au pornit mesajele private. */
  activi: number;
  mesajeActive: number;
};

/** Grupurile de setări: sondajul, textul lui, mesajele private, rezumatul și reminderul. */
export const SetariBot = ({ forma, schimba, exempluData, activi, mesajeActive }: Props) => {
  const comutaZi = (cheie: 'poll_days' | 'summary_days', zi: number) =>
    schimba(cheie, forma[cheie].includes(zi) ? forma[cheie].filter((z) => z !== zi) : [...forma[cheie], zi].sort((a, b) => a - b));

  return (
    <>
      <fieldset className={adminStyles['admin-config-grup']} data-css="admin-config-grup">
        <legend>Sondajul</legend>
        <p className={adminStyles['admin-config-hint']} data-css="admin-config-hint">
          Botul întreabă „vii mâine?", deci sondajul pleacă în ziua dinaintea antrenamentului.
        </p>
        <ZileSaptamana
          eticheta="Zilele sondajului"
          zile={forma.poll_days}
          onComuta={(z) => comutaZi('poll_days', z)}
        />
        <Camp eticheta="Ora sondajului" id="bot-ora-sondaj" valoare={forma.poll_time} tip="time" onSchimba={(v) => schimba('poll_time', v)} />
        <Camp eticheta="Ora antrenamentului" id="bot-ora-antrenament" valoare={forma.training_time} tip="time" onSchimba={(v) => schimba('training_time', v)} />
        <Camp eticheta="Locul" id="bot-loc" valoare={forma.location} onSchimba={(v) => schimba('location', v)} />
      </fieldset>

      <fieldset className={adminStyles['admin-config-grup']} data-css="admin-config-grup">
        <legend>Textul sondajului</legend>
        <p className={adminStyles['admin-config-hint']} data-css="admin-config-hint">
          Gol înseamnă textul de acum. O schimbare ajunge la sondajul următor, iar unul deja în
          grup își păstrează textul. Titlul e pentru sondajul din ziua dinainte; un antrenament
          extra anunțat mai devreme sau în aceeași zi primește „Antrenament” sau „Antrenament azi”.
        </p>
        <div className={styles['admin-sala-text-sondaj']} data-css="admin-sala-text-sondaj">
          <div>
            <Camp
              eticheta="Titlu"
              id="bot-titlu"
              valoare={forma.poll_title ?? ''}
              indiciu="Antrenament mâine"
              onSchimba={(v) => schimba('poll_title', v)}
            />
            <Camp
              eticheta={'Butonul „vin”'}
              id="bot-da"
              valoare={forma.poll_yes_label ?? ''}
              indiciu="✅ Vin!"
              onSchimba={(v) => schimba('poll_yes_label', v)}
            />
            <Camp
              eticheta={'Butonul „nu pot”'}
              id="bot-nu"
              valoare={forma.poll_no_label ?? ''}
              indiciu="❌ Nu pot"
              onSchimba={(v) => schimba('poll_no_label', v)}
            />
          </div>
          <PrevizualizareSondaj
            text={{ titlu: forma.poll_title, da: forma.poll_yes_label, nu: forma.poll_no_label }}
            ora={forma.training_time}
            loc={forma.location}
            data={exempluData}
          />
        </div>
      </fieldset>

      <fieldset className={adminStyles['admin-config-grup']} data-css="admin-config-grup">
        <legend>Mesaje private la confirmarea prezenței</legend>
        <p className={adminStyles['admin-config-hint']} data-css="admin-config-hint">
          {mesajeActive} din {activi} membri activi din grup au mesajele private pornite.
          Pentru activare, apasă „Activează mesajele private” sub sondaj, apoi Start în Telegram.
          Comanda /stop oprește mesajele.
        </p>
        <label className={sharedSala['admin-sala-bifa']} data-css="admin-sala-bifa">
          <input type="checkbox" checked={forma.private_confirmation}
            onChange={e => schimba('private_confirmation', e.target.checked)} />{' '}
          Trimite confirmarea imediat după „Vin”
        </label>
        <label className={adminStyles['admin-config-camp']} data-css="admin-config-camp">
          Reminder privat înainte de antrenament
          <select value={forma.private_reminder_minutes}
            onChange={e => schimba('private_reminder_minutes', Number(e.target.value))}>
            <option value={0}>Oprit</option>
            {[15, 30, 45, 60, 90, 120].map(m => <option key={m} value={m}>{m} {m < 20 ? 'minute' : 'de minute'}</option>)}
          </select>
        </label>
        <p className={adminStyles['admin-config-hint']} data-css="admin-config-hint">
          Mesajele includ data, ora și locul. Reminderul pleacă doar către cei care vin,
          indiferent de pragul pentru grup. Dacă antrenamentul e anulat sau răspunsul se schimbă
          în „Nu pot”, botul nu mai trimite reminderul.
        </p>
      </fieldset>

      <fieldset className={adminStyles['admin-config-grup']} data-css="admin-config-grup">
        <legend>După antrenament</legend>
        <label className={sharedSala['admin-sala-bifa']} data-css="admin-sala-bifa">
          <input type="checkbox" checked={forma.training_feedback}
            onChange={e => schimba('training_feedback', e.target.checked)} />{' '}
          Întreabă în grup cum a fost
        </label>
        <p className={adminStyles['admin-config-hint']} data-css="admin-config-hint">
          Un singur mesaj, fără sunet, la două ore de la start; după un antrenament de seară, a doua zi la 08:30.
          Fiecare notează cât de greu a fost și îți poate scrie în privat. Grupul nu vede răspunsurile,
          iar mesajul spune că organizatorii le văd cu nume.
        </p>
      </fieldset>

      <fieldset className={adminStyles['admin-config-grup']} data-css="admin-config-grup">
        <legend>Rezumatul de dimineață și reminderul</legend>
        <p className={adminStyles['admin-config-hint']} data-css="admin-config-hint">
          Rezumatul pleacă în privat, la admini. Reminderul pleacă în grup cu două ore înainte de
          antrenament, doar dacă au confirmat mai puțini decât pragul.
        </p>
        <ZileSaptamana
          eticheta="Zilele rezumatului"
          zile={forma.summary_days}
          onComuta={(z) => comutaZi('summary_days', z)}
        />
        <Camp eticheta="Ora rezumatului" id="bot-ora-rezumat" valoare={forma.summary_time} tip="time" onSchimba={(v) => schimba('summary_time', v)} />
        <label className={sharedSala['admin-sala-bifa']} data-css="admin-sala-bifa">
          <input
            type="checkbox"
            checked={forma.auto_reminder_enabled}
            onChange={(e) => schimba('auto_reminder_enabled', e.target.checked)}
          />{' '}
          Reminder automat
        </label>
        <Camp
          eticheta="Pragul reminderului (confirmări)"
          id="bot-prag"
          tip="number"
          valoare={String(forma.reminder_threshold)}
          onSchimba={(v) => schimba('reminder_threshold', v === '' ? Number.NaN : Number(v))}
        />
      </fieldset>
    </>
  );
};
