import { profilesEnabled } from '../../../shared/lib/memberAccess';
import adminStyles from '../components/AdminStyles.module.css';
import styles from './AdminDashboard.module.css';
import { useQueryClient } from '@tanstack/react-query';
import { useAdminResource } from '../data/useAdminResource';
import { useAdminMutation } from '../data/useAdminMutation';
import { useSesiuneAdmin } from '../data/adminSession';
import { useDashboardData } from '../zones/evenimente/useDashboardData';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { listEditions, createEdition, listEventConfig, InvalidTokenError } from '../zones/evenimente/api';
import { AdminEmailTab } from '../zones/evenimente/AdminEmailTab';
import { AdminLaunchTab } from '../zones/evenimente/AdminLaunchTab';
import { AdminEventTab } from '../zones/evenimente/AdminEventTab';
import { AdminComingSoonTab } from '../zones/site/AdminComingSoonTab';
import { AdminClipuriTab } from '../zones/site/AdminClipuriTab';
import { AdminOnlineProgram } from '../zones/site/AdminOnlineProgram';
import { EcranPaginaPrincipala } from '../zones/site/EcranPaginaPrincipala';
import { EcranGiveaway } from '../zones/site/EcranGiveaway';
import { EcranAcum } from '../zones/acum/EcranAcum';
import { FurnizorSala } from '../zones/antrenamente';
import { useEcranCurent } from '../navigatie/useEcranCurent';

import { ECRAN_IMPLICIT } from '../navigatie/adminNavigatie';
import { estePeEditie } from '../navigatie/adminNavigatie';
import { LiniaDeTimp } from '../components/LiniaDeTimp';
import { FurnizorSesiuneAdmin } from '../data/adminSession';
import { AdminAntrenamentTab } from '../zones/antrenamente/AdminAntrenamentTab';
import { EcranPrezente } from '../zones/antrenamente/EcranPrezente';
import { EcranConturi } from '../zones/antrenamente/EcranConturi';
import { EcranMembri } from '../zones/antrenamente/EcranMembri';
import { EcranOameni } from '../zones/antrenamente/oameni/EcranOameni';
import { EcranDonatii } from '../zones/antrenamente/EcranDonatii';
import { EcranObiective } from '../zones/antrenamente/EcranObiective';
import { EcranMesaje } from '../zones/antrenamente/EcranMesaje';
import { EcranDupaAntrenament } from '../zones/antrenamente/EcranDupaAntrenament';
import { EcranRealizari } from '../zones/antrenamente/EcranRealizari';
import { EcranFeedback } from '../zones/antrenamente/EcranFeedback';
import { EcranAnaliza } from '../zones/antrenamente/EcranAnaliza';
import { EcranStatistici } from '../zones/statistici/EcranStatistici';
import { EcranGhidBot } from '../zones/antrenamente/EcranGhidBot';
import { EcranProbe } from '../zones/antrenamente/EcranProbe';
import { EcranBot } from '../zones/antrenamente/EcranBot';
import { CadruCuSemnale } from '../components/CadruCuSemnale';
import { AdminTemplatesTab } from '../zones/evenimente/AdminTemplatesTab';
import { AdminEditionTabs } from '../zones/evenimente/AdminEditionTabs';
import { AdminDeliveryTab } from '../zones/evenimente/AdminDeliveryTab';
import { EcranParticipanti } from '../zones/evenimente/participanti/EcranParticipanti';
import { DialoguriParticipanti } from '../zones/evenimente/participanti/DialoguriParticipanti';
import { useParticipanti } from '../zones/evenimente/participanti/useParticipanti';
import { emailuriNelivrate } from '../zones/evenimente/deliveryLog';
import { useCountdown } from '../../../shared/lib/useCountdown';
import { useNow } from '../../../shared/lib/useNow';
import { useEventConfig, useEditionDates } from '../../../shared/lib/useEventConfig';
import { fazaSite, type EcranAdmin } from '../data/stareCurenta';
import { Clopotel, useNoutati } from '../noutati';
import { NotificariZona } from '../../../shared/ui/NotificariZona';
import { Toast, useToast } from '../../../shared/ui/ToastAdmin';

type Props = {
  token: string;
  onLogout: () => void;
  /** Serverul a refuzat tokenul: sesiunea a expirat sau a fost închisă. */
  onExpired: () => void;
};

export const AdminDashboard = ({ token, onLogout, onExpired }: Props) => {
  const { toast, arata: showToast, inchide: inchideToast } = useToast();
  const handleAuthError = useCallback((err: unknown): boolean => {
    if (err instanceof InvalidTokenError) { onExpired(); return true; }
    return false;
  }, [onExpired]);
  return <FurnizorSesiuneAdmin token={token} onAuthError={handleAuthError} showToast={showToast}>
    <ContinutDashboard onLogout={onLogout} />
    <Toast toast={toast} onInchide={inchideToast} />
  </FurnizorSesiuneAdmin>;
};

const ContinutDashboard = ({ onLogout }: Pick<Props, 'onLogout'>) => {
  const { token, onAuthError: handleAuthError, showToast } = useSesiuneAdmin();
  const client = useQueryClient();
  const createEditionMutation = useAdminMutation(createEdition);

  // Ediția deschisă în backoffice. null = încă nu știm ce ediții există.
  const [editie, setEditie] = useState<number | null>(null);
  const [creatingEdition, setCreatingEdition] = useState(false);
  // Ecranul curent, garda de ieșire și fragmentul din adresă trăiesc împreună
  // în `useEcranCurent`: se navighează din trei locuri (registrul de ecrane,
  // acțiunile liniei de timp, semnalele de atenție), iar o gardă pusă pe unul
  // singur ar fi o gardă cu trei sferturi de gaură.
  const { ecran: tab, schimba: schimbaTab, inregistreazaGardaIesire } =
    useEcranCurent(ECRAN_IMPLICIT);
  // Cerere venită de pe linia de timp: deschide tabul „Evenimentul" cu dialogul
  // de ediție nouă pe ecran. Se stinge imediat ce tabul a onorat-o.
  const [deschideDialogEditie, setDeschideDialogEditie] = useState(false);
  // Ediția și capacitatea vin din configul PUBLICAT, nu din bundle: după ce
  // publicarea nu mai cere deploy, un backoffice deschis dintr-un build vechi ar
  // filtra ediția greșită — și nu mai există banner care să explice de ce.
  const config = useEventConfig();
  const CURRENT_EDITION = config.number;
  const { date: editions } = useAdminResource(
    useCallback((t: string, signal: AbortSignal) => listEditions(t, signal), []),
    null, { queryKey: ['evenimente', 'editions', CURRENT_EDITION] }
  );
  useEffect(() => {
    if (editions) setEditie((prev) => prev ?? editions.find((e) => e.este_curenta)?.editie ?? null);
  }, [editions]);
  const refreshEditions = () => void client.invalidateQueries({ queryKey: ['admin-resource', token, 'evenimente', 'editions'] });
  const dates = useEditionDates();
  const { LAUNCH_DATE } = dates;
  const cd = useCountdown(LAUNCH_DATE);
  // Faza pentru chip-ul din antet. Un minut e destul: fazele se masoara in ore
  // si zile, iar countdown-ul la secunda exista deja langa el.
  const acumMs = useNow(60_000);
  const fazaAcum = fazaSite(config, dates, acumMs);

  // Ediția pe care backendul o consideră curentă. Doar ea acceptă modificări:
  // ascunderea butoanelor de aici e comoditate, refuzul real vine din RPC-urile
  // de scriere (`edition_archived` — vezi supabase/sql/supabase-migration-editii-si-email-log.sql).
  const editieCurenta = editions?.find((e) => e.este_curenta)?.editie ?? null;
  // Selecția arhivei aparține numai ecranelor de ediție. Acum și celelalte
  // zone citesc ediția publicată, folosind același ciclu de încărcare.
  const editieDate = estePeEditie(tab) ? editie : (editions === null ? null : CURRENT_EDITION);
  const { rows, waitlist, emailLog, events, loadError, setRows, setWaitlist, refresh, semnaleEditieCurenta } = useDashboardData(editieDate, CURRENT_EDITION, tab);
  const arhiva = editieDate !== null && editieCurenta !== null && editieDate !== editieCurenta;

  /**
   * Semnalul pentru panoul „Acum" care nu vine din ciclul de participanți:
   * există o ciornă nepublicată.
   *
   * O dată la montare, nu la fiecare poll: se schimbă doar când organizatorul
   * acționează în tabul „Eveniment", iar acolo se reîncarcă oricum. Un poll ar fi
   * o cerere în plus la fiecare ciclu, pentru o informație care stă pe loc ore
   * întregi.
   */
  const { date: signalsConfig } = useAdminResource(useCallback((t: string, signal: AbortSignal) => listEventConfig(t, undefined, signal), []), null);
  const ciornaNepublicata = signalsConfig?.some((r) => r.status === 'draft') ?? false;

  const participanti = useParticipanti({
    editieDate, rows, waitlist, setRows, setWaitlist, refresh, locuri: config.slots.total,
  });

  const deschideDinAcum = (ecran: EcranAdmin) => {
    if (estePeEditie(ecran)) setEditie(CURRENT_EDITION);
    schimbaTab(ecran);
  };

  const noutati = useNoutati(deschideDinAcum);

  const all = useMemo(() => rows ?? [], [rows]);
  const waitAll = waitlist ?? [];

  // Câte emailuri au rămas nelivrate (ultima încercare per adresă+subiect e eșec)
  // — badge-ul roșu de pe tabul „Livrare". Aceeași logică pe care o consumă și
  // tabul, din `deliveryLog.ts` — înainte era rescrisă aici, în paralel.
  const nelivrate = useMemo(() => emailuriNelivrate(emailLog ?? []).length, [emailLog]);

  /**
   * Contorul de pe fiecare tab. `null` = nu-l arătăm.
   *
   * Doar acolo unde numărul chiar spune ceva și îl avem deja încărcat. Un „0"
   * afișat cât timp datele se încarcă e o minciună scurtă — dar exact aia o
   * citește organizatorul în clipa în care intră.
   */
  const contorEcran: Record<EcranAdmin, number | null> = {
    acum: null,
    desfasurare: null,
    participanti: rows === null ? null : all.length,
    email: null,
    livrare: null,
    lansare: null,
    eveniment: null,
    clipuri: null,
    antrenament: null,
    'pagina-principala': null,
    'program-online': null,
    'coming-soon': null,
    giveaway: null,
    'giveaway-extragere': null,
    sabloane: null,
    'grup-prezente': null,
    'conturi': null,
    'grup-membri': null,
    oameni: null,
    'grup-donatii': null,
    'grup-obiective': null,
    'grup-mesaje': null,
    'grup-dupa': null,
    'grup-realizari': null,
    'grup-feedback': null,
    'grup-probe': null,
    'grup-analiza': null,
    'grup-bot': null,
    'grup-ghid': null,
    statistici: null,
  };

  /**
   * Calea scurtă de creare, chemată de pe ultimul nod al liniei de timp.
   *
   * Deschide tabul „Evenimentul" CU dialogul de trei câmpuri deja pe ecran.
   * Ideal ar fi fost dialogul chiar peste linie, dar ciorna pe care o produce
   * e ținută în starea locală a tabului, iar mutarea ei în dashboard e un
   * refactor al unui fișier de o mie de linii — disproporționat față de ce
   * câștigă. Organizatorul tot nu mai caută unde stă calea scurtă, ceea ce era
   * problema.
   */
  const porneșteEditiaUrmatoare = () => {
    setDeschideDialogEditie(true);
    schimbaTab('eveniment');
  };

  const handleCreateEdition = () => {
    if (creatingEdition) return;
    setCreatingEdition(true);
    createEditionMutation(token)
      .then((nou) => {
        setEditie(nou);
        refreshEditions();
        showToast({
          kind: 'success',
          msg: `Ediția ${nou} e deschisă. Datele ei le pui din Setup → Evenimentul.`,
        });
      })
      .catch((err) => {
        if (handleAuthError(err)) return;
        showToast({ kind: 'error', msg: 'Nu am putut deschide ediția nouă.' });
      })
      .finally(() => setCreatingEdition(false));
  };

  /** Semnalele ediției deschise, pentru linia de timp. */
  const semnale = {
    nelivrate,
    asteptare: waitAll.length,
    ciornaNepublicata,
    arhiva,
  };
  /**
   * Semnalele pentru Acum și pentru numărul de pe zona Acum (R6, R9): mereu ale
   * ediției curente, chiar când în Evenimente e deschisă o arhivă.
   */
  const semnaleAcum = { ...semnale, ...semnaleEditieCurenta, arhiva: false };

  return (
    <>
      <FurnizorSala>
      <CadruCuSemnale
        semnale={semnaleAcum}
        ecran={tab}
        onEcran={schimbaTab}
        faza={fazaAcum}
        countdown={
          cd.done ? null : `Anunț în ${cd.zile}z ${cd.ore}h ${cd.minute}m ${cd.secunde}s`
        }
        contorEcran={contorEcran}
        clopotel={<Clopotel noutati={noutati} onEcran={deschideDinAcum} />}
        onLogout={onLogout}
        selectorEditie={
          /* Selectorul de ediție apare DOAR pe ecranele care filtrează pe
             ediție (R4). Pe antrenamente sau pe site n-ar filtra nimic, iar un
             control care nu face nimic pe ecranul pe care stă minte. */
          estePeEditie(tab) ? (
            <AdminEditionTabs
              editions={editions}
              selected={editie}
              onSelect={setEditie}
              onCreate={handleCreateEdition}
              creating={creatingEdition}
            />
          ) : undefined
        }
      >
        {arhiva && estePeEditie(tab) && (
          <div className={adminStyles['admin-banner']} data-css="admin-banner" role="status">
            <strong>Ediția {editie} e încheiată.</strong> O vezi ca arhivă: datele rămân
            întregi, dar nu se mai poate adăuga, edita sau șterge nimic. Exportul CSV
            funcționează. Ediția activă acum e {editieCurenta}.
          </div>
        )}

        {tab === 'acum' && (
          <EcranAcum
            semnale={semnaleAcum}
            faza={fazaAcum}
            config={config}
            inscrisi={rows === null ? null : all.length}
            asteptare={waitlist === null ? null : waitAll.length}
            onEcran={deschideDinAcum}
            onEditieNoua={porneșteEditiaUrmatoare}
          />
        )}

        {tab === 'desfasurare' && (
          <LiniaDeTimp
            semnale={semnale}
            onTab={schimbaTab}
            onEditieNoua={porneșteEditiaUrmatoare}
            arhiva={arhiva}
          />
        )}

        {tab === 'antrenament' && <AdminAntrenamentTab inregistreazaGardaIesire={inregistreazaGardaIesire} />}

        {/* Grupul din parc. Ecranele își iau singure datele (un singur bloc,
            vezi `sala/useSala.ts`): nu țin de ediția deschisă și n-au de ce să
            încarce odată cu participanții. */}
        {tab === 'grup-prezente' && <EcranPrezente />}
        {tab === 'grup-probe' && <EcranProbe />}
        {profilesEnabled && tab === 'conturi' && <EcranConturi />}
        {tab === 'grup-membri' && <EcranMembri />}
        {tab === 'oameni' && <EcranOameni />}
        {tab === 'grup-donatii' && <EcranDonatii />}
        {tab === 'grup-obiective' && <EcranObiective />}
        {tab === 'grup-mesaje' && <EcranMesaje />}
        {tab === 'grup-dupa' && <EcranDupaAntrenament />}
        {tab === 'grup-realizari' && <EcranRealizari inregistreazaGardaIesire={inregistreazaGardaIesire} />}
        {tab === 'grup-feedback' && <EcranFeedback />}
        {tab === 'grup-analiza' && <EcranAnaliza />}
        {tab === 'statistici' && <EcranStatistici />}
        {tab === 'grup-ghid' && <EcranGhidBot onEcran={schimbaTab} />}
        {tab === 'grup-bot' && <EcranBot inregistreazaGardaIesire={inregistreazaGardaIesire} />}

        {tab === 'sabloane' && (
          <AdminTemplatesTab />
        )}

        {tab === 'email' && (
          <AdminEmailTab
            rows={all}
            waitlist={waitAll}
            editie={editie ?? CURRENT_EDITION}
            emailLog={emailLog ?? []}
            readOnly={arhiva}
          />
        )}

        {tab === 'livrare' && (
          <AdminDeliveryTab
            editie={editie ?? CURRENT_EDITION}
            log={emailLog}
            participanti={all}
            readOnly={arhiva}
            onRefresh={refresh}
          />
        )}

        {tab === 'eveniment' && (
          <AdminEventTab
            inregistreazaGardaIesire={inregistreazaGardaIesire}
            deschideDialogNou={deschideDialogEditie}
            onDialogNouDeschis={() => setDeschideDialogEditie(false)}
          />
        )}

        {tab === 'clipuri' && (
          <AdminClipuriTab inregistreazaGardaIesire={inregistreazaGardaIesire} />
        )}

        {tab === 'pagina-principala' && <EcranPaginaPrincipala inregistreazaGardaIesire={inregistreazaGardaIesire} />}
        {tab === 'program-online' && <AdminOnlineProgram register={inregistreazaGardaIesire} />}

        {tab === 'coming-soon' && (
          <AdminComingSoonTab
          />
        )}

        {/* Își ia singur datele, ca ecranele grupului: nu ține de ediția deschisă. */}
        {(tab === 'giveaway' || tab === 'giveaway-extragere') && (
          <EcranGiveaway scena={tab === 'giveaway-extragere'} onEcran={schimbaTab} />
        )}

        {tab === 'lansare' && (
          <div className={styles['admin-launch']} data-css="admin-launch">
            <AdminLaunchTab />
          </div>
        )}

        {tab === 'participanti' && (
          <EcranParticipanti
            participanti={participanti}
            editie={editie ?? CURRENT_EDITION}
            arhiva={arhiva}
            rows={rows}
            waitlist={waitlist}
            emailLog={emailLog}
            events={events}
            loadError={loadError}
            locuri={config.slots.total}
            locuriAsteptare={config.slots.waitlist}
            nelivrate={nelivrate}
            onLivrare={() => schimbaTab('livrare')}
          />
        )}
      </CadruCuSemnale>
      </FurnizorSala>

      <DialoguriParticipanti participanti={participanti} />
      <NotificariZona notificari={noutati.pePagina} onInchide={noutati.inchideNotificarea} />
    </>
  );
};
