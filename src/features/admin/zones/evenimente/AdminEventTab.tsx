import { useAdminResource } from '../../data/useAdminResource';
import shared1 from './EvenimenteStyles.module.css';
import adminStyles from '../../components/AdminStyles.module.css';
import adminRoot from '../../components/RadacinaAdmin.module.css';
import { useCallback, useMemo, useState } from 'react';
import { listEmailLog } from './api';
import type { LivrareReminder } from './remindere';
import type { EventConfig } from '../../../../shared/content/eventConfig';
import { avertismenteEventConfig } from './eventConfigForm';
import { Blocat } from './eventTab/primitive';
import { DialogEditieNoua } from './eventTab/DialogEditieNoua';
import { DialogPublicare } from './eventTab/DialogPublicare';
import { RezumatPublicat } from './eventTab/RezumatPublicat';
import { AvertismentBuildVechi, AvertismentCiorne } from './eventTab/AvertismenteEditie';
import { VersiuniAnterioare } from './eventTab/VersiuniAnterioare';
import { PREVIEW_URL, useCiornaEveniment } from './eventTab/useCiornaEveniment';
import { GrupCeArata } from './eventTab/grupuri/GrupCeArata';
import { GrupLocuri } from './eventTab/grupuri/GrupLocuri';
import { GrupUnde } from './eventTab/grupuri/GrupUnde';
import { GrupEditia } from './eventTab/grupuri/GrupEditia';
import { GrupRemindere } from './eventTab/grupuri/GrupRemindere';
import { GrupInstagram } from './eventTab/grupuri/GrupInstagram';
import { GrupCand } from './eventTab/grupuri/GrupCand';
import { fetchBuildInfo, campuriVechiInBuild } from './buildFingerprint';
import { InvelisEditare } from '../../components/InvelisEditare';
import { descrieMoment, problemePeCamp } from './eventConfigFields';
import { reperele } from './reperele';
import { useNow } from '../../../../shared/lib/useNow';

type Props = {
  /**
   * Predă dashboardului garda „pot pleca din tab?" — el o consultă înainte să
   * schimbe tabul, pentru că schimbarea DEMONTEAZĂ tabul ăsta cu tot cu ciorna
   * din el. `null` o retrage.
   */
  inregistreazaGardaIesire: (garda: (() => boolean) | null) => void;
  /**
   * Cerere venită de pe linia de timp: deschide dialogul de ediție nouă imediat
   * ce tabul se montează. Calea scurtă e chemată de acolo, nu căutată aici.
   */
  deschideDialogNou?: boolean;
  /** Confirmă că cererea de mai sus a fost onorată, ca să nu se repete. */
  onDialogNouDeschis?: () => void;
};

export const AdminEventTab = ({
  inregistreazaGardaIesire,
  deschideDialogNou = false,
  onDialogNouDeschis,
}: Props) => {
  const {
    incarcat, ciorna, publicat, ciorne, versiuni, editieIncarcata,
    probleme, nesalvat, atentieNumar, refuz,
    salveaza, publica, ocupat,
    confirmPublicare, setConfirmPublicare,
    mutareOferita, mutaTot, ancoreaza,
    seteaza, seteazaRemindere,
    pornesteCiorna, porneteDinPublicat, deschideCiorna, renunta,
    previzualizeaza, salveazaCiorna, publicaCiorna, revino,
  } = useCiornaEveniment(inregistreazaGardaIesire);
  const [dialogEditieNoua, setDialogEditieNoua] = useState(false);
  const { date: build } = useAdminResource(
    useCallback((_token: string, signal: AbortSignal) => fetchBuildInfo(signal), []), null
  );
  /**
   * Livrările ediției din ciornă, ca orarul de remindere să poată spune ce a
   * plecat, nu doar ce ar trebui să plece.
   *
   * `null` = n-am putut citi jurnalul, și e diferit de `[]`: pe un jurnal
   * indisponibil fiecare reminder scadent ar deveni „neplecat", o afirmație la
   * fel de falsă ca aceea pe care o repară grupul.
   */
  const editieCiorna = ciorna?.number;
  const { date: livrari } = useAdminResource(
    useCallback(async (t: string, signal: AbortSignal): Promise<LivrareReminder[]> => {
      const jurnal = await listEmailLog(t, editieCiorna, false, signal);
      return jurnal.filter((r) => r.mod === 'broadcast')
        .map((r) => ({ sablon: r.sablon, status: r.status, la: Date.parse(r.created_at) }))
        .filter((l) => Number.isFinite(l.la));
    }, [editieCiorna]), null, { enabled: editieCiorna !== undefined, resetKey: editieCiorna }
  );

  // Meta de share e injectată la build, deci o publicare o lasă în urmă până la
  // următorul deploy. Notificare, nu blocaj.
  const campuriVechi = build && publicat ? campuriVechiInBuild(build, publicat) : [];

  const avertismente = ciorna ? avertismenteEventConfig(ciorna) : [];
  // Aceleași probleme, dar indexate pe câmp — ca să apară lângă inputul vinovat.
  const erori = problemePeCamp(probleme);
  // Doar pentru „peste 3 luni” de sub datele calendaristice. Un minut e destul:
  // nimeni nu se uită la ecoul ăsta ca la un cronometru.
  const acum = useNow(60_000);

  // Desfășurarea ediției, în ordine. Lista e goală cât timp un format e stricat
  // — validarea spune deja care câmp, iar o linie de timp desenată din `NaN`
  // ar fi o afirmație falsă despre document.
  const repere = useMemo(() => (ciorna ? reperele(ciorna, acum) : []), [ciorna, acum]);

  /**
   * Duce la primul câmp invalid: îl deschide, îl aduce în ecran, îl focusează.
   *
   * „3 câmpuri de reparat" era text inert — spunea CÂTE, niciodată CARE, iar
   * căutarea trecea prin șapte grupuri. Ordinea din `validateEventConfig` e
   * ordinea documentului, deci „primul" e și cel de sus. Grupurile cu eroare
   * sînt deja deschise de la sine, deci elementul e randat.
   */
  const laPrimaEroare = () => {
    const prima = probleme[0];
    if (!prima) return;
    const container = document.querySelector(`[data-camp="${prima.camp}"]`);
    const control = container?.querySelector<HTMLElement>('input, select, textarea');
    // `block: center` și nu `nearest`: bara lipită de jos acoperă exact ultima
    // treime a formularului, iar un câmp adus „cât mai puțin" ajunge sub ea.
    // Apelul e opțional pentru că jsdom nu implementează derularea; focusul,
    // care e partea verificabilă, se face oricum.
    (control ?? container)?.scrollIntoView?.({ block: 'center' });
    control?.focus();
  };

  /**
   * Are vreunul dintre câmpurile grupului o problemă?
   *
   * Un grup cu erori se deschide singur și nu se mai poate închide: altfel
   * „Publică" ar rămâne blocat de o eroare ascunsă sub un capac, iar bannerul
   * de sus ar spune CE e greșit fără să arate UNDE.
   */
  const areEroare = (campuri: string[]): boolean => campuri.some((c) => erori.has(c));

  /**
   * Dialogul e deschis fie fiindcă s-a apăsat butonul de aici, fie fiindcă
   * linia de timp a cerut calea scurtă.
   *
   * Derivat la randare, nu scris dintr-un efect: un efect ar fi însemnat o
   * rundă de randare în plus pentru o stare care se poate citi direct. Cererea
   * de afară așteaptă `publicat` — dialogul pornește ciorna DIN ediția
   * publicată, deci fără ea n-ar avea din ce moșteni — și se stinge la
   * închidere, prin `inchideDialogNou`.
   */
  const arataDialogEditieNoua = dialogEditieNoua || (deschideDialogNou && publicat !== null);

  const inchideDialogNou = () => {
    setDialogEditieNoua(false);
    onDialogNouDeschis?.();
  };

  const creeazaDinDialog = (noua: EventConfig) => {
    inchideDialogNou();
    pornesteCiorna(noua);
  };

  if (!incarcat) {
    return (
      <section className={adminStyles['admin-table-section']} data-css="admin-table-section">
        <div className={shared1['admin-empty']} data-css="admin-empty">Se încarcă…</div>
      </section>
    );
  }

  const actiuni = (
    <>
          {ciorna === null ? (
            <>
              <button type="button" className={adminRoot['admin-btn-ghost']} data-css="admin-btn-ghost" onClick={porneteDinPublicat}>
                Editează ediția {publicat?.number ?? ''}
              </button>
              <button
                type="button"
                className={adminStyles['admin-btn-accent']} data-css="admin-btn-accent"
                disabled={!publicat}
                onClick={() => setDialogEditieNoua(true)}
              >
                + Ciornă pentru ediția {(publicat?.number ?? 0) + 1}
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                className={adminRoot['admin-btn-ghost']} data-css="admin-btn-ghost"
                // Abandonul demontează bara, deci un refuz apărut după el n-ar
                // avea unde să se afișeze — exact garanția pe care o dăm.
                disabled={ocupat}
                onClick={renunta}
              >
                Renunță
              </button>
              {/* Salveaza / Previzualizeaza / Publica traiesc DOAR in bara
                  lipita jos, prin inveliș. Aceleasi trei butoane si sus, si
                  jos, inseamna ca la fiecare apasare intrebi care set e cel
                  „real". */}
            </>
          )}
    </>
  );

  return (
    <InvelisEditare
      titlu="Evenimentul"
      descriere="Data, locul, locurile și ce arată pagina — se publică fără deploy."
      actiuni={actiuni}
      rezumat={publicat && <RezumatPublicat publicat={publicat} acum={acum} />}
      bara={
        ciorna === null
          ? null
          : {
              identitate: <strong>Ediția {ciorna.number}</strong>,
              detaliu: descrieMoment(ciorna.start, ciorna.tz, acum) || ciorna.start,
              nesalvat,
              probleme: probleme.map((p) => p.camp),
              onPrimaProblema: laPrimaEroare,
              refuz,
              ocupat,
              poatePublica: probleme.length === 0,
              onPreviz: previzualizeaza,
              urlPreviz: PREVIEW_URL,
              onSalveaza: salveazaCiorna,
              onPublica: () => setConfirmPublicare(true),
              seSalveaza: salveaza,
              sePublica: publica,
            }
      }
    >
      <AvertismentCiorne
        ciorne={ciorne}
        editieIncarcata={editieIncarcata}
        ocupat={ocupat}
        onDeschide={deschideCiorna}
      />
      <AvertismentBuildVechi campuri={campuriVechi} />

      {ciorna === null ? (
        <>
          {/* Fără ciornă deschisă bara nu se randează, iar „Revino la asta" e
              tocmai butonul care se apasă de aici. Refuzul lui are nevoie de un
              loc al lui, altfel rămâne doar pe toast. */}
          {refuz && (
            <div className={`${adminStyles['admin-banner']} warn`} data-css="admin-banner warn" role="status">
              {refuz}
            </div>
          )}
          <div className={shared1['admin-empty']} data-css="admin-empty">
            Nicio ciornă deschisă. Pornește una ca să schimbi ediția — nimic nu ajunge pe site până
            nu apeși „Publică”.
          </div>
        </>
      ) : (
        <Blocat.Provider value={ocupat}>
        <div className={adminStyles['admin-config-form']} data-css="admin-config-form">
          {probleme.length > 0 && (
            <div className={`${adminStyles['admin-banner']} warn`} data-css="admin-banner warn" role="status">
              <strong>Configul nu se poate publica încă:</strong>
              <ul>
                {probleme.map((p) => (
                  <li key={`${p.camp}-${p.mesaj}`}>{p.mesaj}</li>
                ))}
              </ul>
            </div>
          )}

          {avertismente.map((a) => (
            <div className={adminStyles['admin-banner']} data-css="admin-banner" role="status" key={a.mesaj}>
              {a.mesaj}
            </div>
          ))}

          <GrupEditia
            ciorna={ciorna}
            seteaza={seteaza}
            erori={erori}
            areEroare={areEroare}
            atentieNumar={atentieNumar}
          />

          <GrupCand
            ciorna={ciorna}
            seteaza={seteaza}
            erori={erori}
            areEroare={areEroare}
            acum={acum}
            repere={repere}
            mutareOferita={mutareOferita}
            onMutaTot={mutaTot}
            onAncoreaza={ancoreaza}
          />

          <GrupUnde
            ciorna={ciorna}
            seteaza={seteaza}
            erori={erori}
            areEroare={areEroare}
          />

          <GrupLocuri
            ciorna={ciorna}
            seteaza={seteaza}
            erori={erori}
            areEroare={areEroare}
          />

          <GrupRemindere
            ciorna={ciorna}
            seteazaRemindere={seteazaRemindere}
            erori={erori}
            acum={acum}
            livrari={livrari}
          />

          <GrupCeArata
            ciorna={ciorna}
            seteaza={seteaza}
          />

          <GrupInstagram ciorna={ciorna} seteaza={seteaza} />

        </div>
        </Blocat.Provider>
      )}

      <VersiuniAnterioare versiuni={versiuni} ocupat={ocupat} onRevino={revino} />

      {arataDialogEditieNoua && publicat && (
        <DialogEditieNoua
          publicat={publicat}
          onCreeaza={creeazaDinDialog}
          onAnuleaza={inchideDialogNou}
        />
      )}

      {confirmPublicare && ciorna && (
        <DialogPublicare
          ciorna={ciorna}
          publicat={publicat}
          onPublica={publicaCiorna}
          onInchide={() => setConfirmPublicare(false)}
        />
      )}
    </InvelisEditare>
  );
};
