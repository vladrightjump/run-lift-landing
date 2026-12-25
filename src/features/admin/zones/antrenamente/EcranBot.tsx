import sharedSala from './SalaStyles.module.css';
import adminStyles from '../../components/AdminStyles.module.css';
import styles from './EcranBot.module.css';
import { TrialSettings } from './TrialSettings';
import { useEffect, useState } from 'react';
import {
  pornesteBot,
  salveazaConfigBot,
  trimiteComanda,
  type ComandaAcum,
  type SalaConfig,
} from './api';
import { CartelaStare } from './bot/CartelaStare';
import { DialogComanda } from './bot/DialogComanda';
import { JurnalComenzi } from './bot/JurnalComenzi';
import { MesajGrup } from './bot/MesajGrup';
import { SetariBot } from './bot/SetariBot';
import { configEgal, dinServer, problemeConfig } from './configBot';
import { plusZile, urmatorulSondaj } from './sondaj';
import { zileAnulate } from './model';
import { stareBot } from './stareBot';
import { useSala } from './useSala';
import { useNow } from '../../../../shared/lib/useNow';
import { Button } from '../../../../shared/ui/Button';

type Props = {
  inregistreazaGardaIesire: (garda: (() => boolean) | null) => void;
};

/**
 * Botul de Telegram — configurat din când în când, verificat dintr-o privire
 * (R11–R14, F3).
 *
 * Sus, răspunsul la „merge?": dacă botul e pornit, dacă răspunde și când pleacă
 * următorul sondaj. Apoi setările (orarul și textul sondajului, cu
 * previzualizarea mesajului din grup), comenzile „acum" și jurnalul lor.
 *
 * Setările se salvează explicit, cu gardă la ieșire: o schimbare de oră lăsată
 * nesalvată ar însemna un sondaj care pleacă la ora veche fără ca nimeni să știe
 * de ce. Pornit/oprit, în schimb, se aplică pe loc — e un comutator, ca în gym-app.
 */
export const EcranBot = ({ inregistreazaGardaIesire }: Props) => {
  const { date, eroare, ocupat, fa } = useSala();
  const acum = new Date(useNow(30_000));
  const salvat = date ? dinServer(date.config) : null;
  const [trialDirty, setTrialDirty] = useState(false);
  const [ciorna, setCiorna] = useState<SalaConfig | null>(null);
  const [deConfirmat, setDeConfirmat] = useState<ComandaAcum | null>(null);

  // Formularul pornește din setările salvate și nu le mai urmează după ce l-ai
  // atins: reîmprospătarea de la 15 secunde n-are voie să-ți șteargă ce scrii.
  // Excepție: pornit/oprit. Îl schimbă doar comutatorul, pe loc, deci ciorna nu
  // are voie să poarte o valoare veche (și nici s-o salveze înapoi).
  const forma = ciorna && salvat ? { ...ciorna, enabled: salvat.enabled } : salvat;
  const nesalvat = forma !== null && salvat !== null && ciorna !== null && !configEgal(forma, salvat);

  const potPleca = (): boolean =>
    (!nesalvat && !trialDirty) || window.confirm('Setările botului nu sunt salvate. Dacă pleci acum, se pierd. Continui?');

  useEffect(() => {
    inregistreazaGardaIesire(potPleca);
    return () => inregistreazaGardaIesire(null);
  });

  useEffect(() => {
    if (!nesalvat && !trialDirty) return;
    const avertizeaza = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', avertizeaza);
    return () => window.removeEventListener('beforeunload', avertizeaza);
  }, [nesalvat, trialDirty]);

  if (!date || !forma || !salvat) {
    return (
      <p className={adminStyles['admin-config-hint']} data-css="admin-config-hint" role="status">
        {eroare ? 'Nu s-au putut încărca setările botului. Reîncearcă peste câteva secunde.' : 'Se încarcă…'}
      </p>
    );
  }

  const schimba = <K extends keyof SalaConfig>(cheie: K, valoare: SalaConfig[K]) =>
    setCiorna({ ...forma, [cheie]: valoare });

  const activi = date.membri.filter(m => m.status === 'active' && m.telegram_membership === 'in_group');
  const mesajeActive = activi.filter(m => m.bot_dm_enabled && m.telegram_user_id).length;
  const probleme = problemeConfig(forma);
  const stare = stareBot(date.config?.enabled ?? null, date.comenzi, acum);
  const anulate = zileAnulate(date);
  const sondaj = urmatorulSondaj(salvat.poll_days, salvat.poll_time, acum, anulate);
  const exempluData = urmatorulSondaj(forma.poll_days, forma.poll_time, acum)?.antrenament ?? date.azi;
  // O comandă la fel, încă în așteptare: a doua apăsare n-ar trimite nimic în plus.
  const inAsteptare = new Set(date.comenzi.filter((c) => c.status === 'pending').map((c) => c.action));
  // „Trimite acum" e mereu despre antrenamentul de mâine (ziua de la Chișinău).
  const maine = date.antrenamente.find((a) => a.session_date === plusZile(date.azi, 1));
  const sondajMainePlecat = maine?.poll_sent === true && maine.status !== 'cancelled';

  return (
    <div className={sharedSala['admin-sala']} data-css="admin-sala">
      <CartelaStare
        stare={stare}
        sondaj={sondaj}
        pornit={salvat.enabled}
        ocupat={ocupat}
        onComuta={() =>
          void fa((t) => pornesteBot(t, !salvat.enabled), salvat.enabled ? 'Botul e oprit.' : 'Botul e pornit.')
        }
      />

      <form
        className={adminStyles['admin-config-form']} data-css="admin-config-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (probleme.length > 0 || !nesalvat) return;
          // Ce scrii cât se salvează nu se pierde: ciorna se golește doar dacă n-a
          // mai fost atinsă de la apăsare (fiecare schimbare face o ciornă nouă).
          const trimisa = ciorna;
          void fa((t) => salveazaConfigBot(t, { ...forma, enabled: salvat.enabled }), 'Setările botului sunt salvate.').then(
            (ok) => ok && setCiorna((c) => (c === trimisa ? null : c))
          );
        }}
      >
        <SetariBot
          forma={forma}
          schimba={schimba}
          exempluData={exempluData}
          activi={activi.length}
          mesajeActive={mesajeActive}
        />

        {probleme.length > 0 && (
          <ul className={styles['admin-sala-probleme']} data-css="admin-sala-probleme" role="alert">
            {probleme.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        )}

        <div className={adminStyles['admin-table-actions']} data-css="admin-table-actions">
          {nesalvat && <span className={styles['admin-sala-nesalvat']} data-css="admin-sala-nesalvat">Nesalvat</span>}
          <Button compact variant="ghost" data-css="admin-btn-ghost"
            disabled={!nesalvat || ocupat}
            onClick={() => setCiorna(null)}
          >
            Renunță la modificări
          </Button>
          <Button compact type="submit" data-css="admin-btn-accent" disabled={!nesalvat || probleme.length > 0 || ocupat}>
            Salvează setările
          </Button>
        </div>
      </form>

      <TrialSettings onDirty={setTrialDirty} />
      <section className={adminStyles['admin-config-grup']} data-css="admin-config-grup" aria-labelledby="bot-acum">
        <h3 id="bot-acum">Acum</h3>
        <p className={adminStyles['admin-config-hint']} data-css="admin-config-hint">
          Botul execută comanda în cel mult un minut. Cât una așteaptă, butonul ei stă blocat.
        </p>
        <div className={`${adminStyles['admin-table-actions']} ` + styles['admin-sala-comenzi']} data-css="admin-table-actions admin-sala-comenzi">
          <Button compact variant="ghost" data-css="admin-btn-ghost"
            disabled={ocupat || inAsteptare.has('send_poll')}
            onClick={() => setDeConfirmat('send_poll')}
          >
            {inAsteptare.has('send_poll') ? 'Sondajul e în așteptare…' : 'Trimite sondajul acum'}
          </Button>
          <Button compact variant="ghost" data-css="admin-btn-ghost"
            disabled={ocupat || inAsteptare.has('send_reminder')}
            onClick={() => setDeConfirmat('send_reminder')}
          >
            {inAsteptare.has('send_reminder') ? 'Reminderul e în așteptare…' : 'Trimite reminderul acum'}
          </Button>
          <Button compact variant="ghost" data-css="admin-btn-ghost"
            disabled={ocupat || inAsteptare.has('send_summary')}
            onClick={() => void fa((t) => trimiteComanda(t, 'send_summary'), 'Rezumatul pleacă la admini în cel mult un minut.')}
          >
            {inAsteptare.has('send_summary') ? 'Rezumatul e în așteptare…' : 'Trimite rezumatul acum'}
          </Button>
        </div>
      </section>

      <MesajGrup membri={date.membri} ocupat={ocupat} onTrimite={(html) => fa((t) => trimiteComanda(t, 'send_message', html), 'Mesajul pleacă în grup în cel mult un minut.')} />

      <JurnalComenzi comenzi={date.comenzi} />

      {deConfirmat && (
        <DialogComanda
          comanda={deConfirmat}
          sondajMainePlecat={sondajMainePlecat}
          onInchide={() => setDeConfirmat(null)}
          onTrimite={() => {
            const c = deConfirmat;
            setDeConfirmat(null);
            void fa(
              (t) => trimiteComanda(t, c),
              c === 'send_poll' ? 'Sondajul apare în grup în cel mult un minut.' : 'Reminderul pleacă în cel mult un minut.'
            );
          }}
        />
      )}
    </div>
  );
};
