import { profilesEnabled } from '../../../shared/lib/memberAccess';
import shared3 from '../../../shared/ui/PublicControls.module.css';
import shared1 from './RegistrationStyles.module.css';
import styles from './RegistrationForm.module.css';
import { useEffect, useRef } from 'react';
import { useEventConfig, useEditionStrings } from '../../../shared/lib/useEventConfig';
import type { PublicStats } from '../data/api';
import type { useRegistration } from '../hooks/useRegistration';
import { markJustSignedUp } from '../../../shared/lib/justSignedUp';
import { useSuccessRedirect } from '../hooks/useSuccessRedirect';
import { AccountChoice, AccountActivation, AccountLink } from './AccountRegistration';
import { CampDataNasterii, CampInscriere, FormularInscriere, reiaFormularul } from './FormularInscriere';
import {
  ActiuniSucces,
  AntetLocuri,
  BaraLocuri,
  BifaAcord,
  BifaSucces,
  ButonReincearca,
  ButonReset,
  ButonTrimite,
  IconEroare,
  LinkContact,
  BaraIncarcare,
  TEXT_EROARE_MESAJ,
  TEXT_EROARE_TITLU,
  TEXT_INCARCARE,
  TEXT_SUCCES_ASTEPTARE,
  textInchis,
} from './registrationStates';

/**
 * Formularul de înscriere, ambalabil oriunde: pe pagina `/inscriere` și în
 * overlay-ul de pe landing. Aceleași stări ca secțiunea 03 de pe landing
 * (`form → loading → success/error` + „închis"), dar:
 *   · câmpurile pe o singură coloană, cu tastatură potrivită pe telefon,
 *   · confirmarea anunță locul ocupat și are numărătoare inversă spre lista
 *     de participanți.
 *
 * Nici logica, nici prezentarea stărilor nu mai sunt duplicate: prima vine din
 * `useRegistration`, a doua din `registrationStates.tsx`. Aici rămâne doar ce
 * ține de suprafața asta.
 */

type Props = {
  reg: ReturnType<typeof useRegistration>;
  stats: PublicStats | null;
  /** `true` → după confirmare redirecționăm spre `/#participanti`. */
  redirect?: boolean;
  /** Afișat sub formular (ex. „Vezi tot despre eveniment →"). */
  footerSlot?: React.ReactNode;
  /** Primul câmp primește focus la montare (pagina /inscriere, overlay). */
  autoFocus?: boolean;
};

export const RegistrationForm = ({ reg, stats, redirect = false, footerSlot, autoFocus = false }: Props) => {
  const config = useEventConfig();
  const TOTAL_SLOTS = config.slots.total;
  const { EVENT_SUMMARY_LINE, SUCCESS_SEE_YOU } = useEditionStrings();
  const {
    waitlistMode, waitlistLeft, slots, isSoldOut, isWaitlistFull, showForm, closedReason,
    phase, errors, confirmName, submittedAsWaitlist, formRef, clearErrorFor, resetForm,
  } = reg;

  const firstFieldRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (autoFocus && showForm) firstFieldRef.current?.focus({ preventScroll: true });
  }, [autoFocus, showForm]);

  // Flagul pentru bannerul verde de pe landing — pus o singură dată, la succes.
  useEffect(() => {
    if (phase !== 'success' || !redirect) return;
    markJustSignedUp({
      prenume: confirmName,
      loc: submittedAsWaitlist ? null : slots.occupied,
      waitlist: submittedAsWaitlist,
    });
  }, [phase, redirect, confirmName, submittedAsWaitlist, slots.occupied]);

  // Cine are ceva de văzut în cont rămâne aici, ca să apuce să apese.
  const spreCont = !!reg.activation || reg.inAccount;
  const rd = useSuccessRedirect({ active: phase === 'success', enabled: redirect && !spreCont });

  return (
    <div className={styles.layout1}>
      {/* Locuri rămase — lipit peste formular, ca pe landing */}
      <div
        className={styles.layout2}
      >
        <AntetLocuri>
          <span
            className={styles.text3 + ' ' + (slots.remaining <= 3 ? styles.text3On0 : styles.text3Off0)}
          >
            {stats ? slots.remaining : '–'} / {TOTAL_SLOTS}
          </span>
        </AntetLocuri>
        <BaraLocuri total={TOTAL_SLOTS} ocupate={slots.occupied} className={styles.locuri} animat={false} />
        {isSoldOut && !isWaitlistFull && (
          <p className={styles.copy4}>
            Locurile s-au epuizat. Completează formularul și intri pe lista de așteptare
            ({waitlistLeft} {waitlistLeft === 1 ? 'loc' : 'locuri'} rămase).
          </p>
        )}
      </div>

      {showForm && (
        <FormularInscriere reg={reg} className={styles.element5}>
          <CampInscriere reg={reg} nume="nume" campRef={firstFieldRef} />
          <CampInscriere reg={reg} nume="prenume" />
          <CampInscriere reg={reg} nume="telefon" inputMode="tel" />
          <CampInscriere reg={reg} nume="email" inputMode="email" />

          <CampDataNasterii reg={reg} hint="Minim 14 ani în ziua evenimentului." />

          {profilesEnabled && <AccountChoice formRef={formRef} />}
          <BifaAcord
            eroare={errors.acord}
            onClear={() => clearErrorFor('acord')}
            className={styles.acord}
          />

          <ButonTrimite peListaDeAsteptare={waitlistMode} className={styles.trimite} />
          <p className={styles.copy6}>
            Primești confirmarea pe email imediat. {EVENT_SUMMARY_LINE}
          </p>
          {footerSlot}
        </FormularInscriere>
      )}

      {closedReason && (
        <div className={shared1['e3-reg-panel'] + ' ' + styles['e3-reg-panel-compact']} data-css={"e3-reg-panel e3-reg-panel-compact"}>
          <div className={shared1['e3-reg-panel-title']} data-css={"e3-reg-panel-title"}>{textInchis(closedReason).titlu}</div>
          <p className={shared1['e3-reg-panel-msg']} data-css={"e3-reg-panel-msg"}>
            {textInchis(closedReason).mesaj}
          </p>
          <LinkContact className={styles.contact} />
        </div>
      )}

      {phase === 'loading' && (
        <div className={shared1['e3-reg-panel'] + ' ' + shared1['e3-reg-panel-loading']} data-css={"e3-reg-panel e3-reg-panel-loading"}>
          <BaraIncarcare />
          <div className={shared1['e3-reg-panel-title'] + ' ' + shared1['e3-reg-panel-wait']} data-css={"e3-reg-panel-title e3-reg-panel-wait"}>{TEXT_INCARCARE}</div>
        </div>
      )}

      {phase === 'success' && (
        <div className={shared1['e3-reg-panel'] + ' ' + styles['e3-reg-panel-compact'] + ' ' + shared1['e3-reg-panel-ok']} data-css={"e3-reg-panel e3-reg-panel-compact e3-reg-panel-ok"}>
          <BifaSucces />
          <div className={shared1['e3-reg-panel-title']} data-css={"e3-reg-panel-title"}>
            {submittedAsWaitlist ? 'Ești pe lista de așteptare, ' : 'Te-ai înscris, '}
            {confirmName}!
          </div>
          <p className={shared1['e3-reg-panel-msg']} data-css={"e3-reg-panel-msg"}>
            {submittedAsWaitlist
              ? TEXT_SUCCES_ASTEPTARE
              : `Locul ${slots.occupied} din ${TOTAL_SLOTS}. Ți-am trimis emailul de confirmare cu toate detaliile. ${SUCCESS_SEE_YOU}`}
          </p>
          {reg.activation && <AccountActivation activation={reg.activation} />}
          {reg.inAccount && <AccountLink />}
          {!submittedAsWaitlist && <ActiuniSucces config={config} />}

          {/* Numărătoare inversă spre pagina evenimentului — orice atingere o oprește. */}
          {redirect && !spreCont && !rd.cancelled && (
            <div className={styles.layout7}>
              <div className={styles.layout8}>
                Te ducem la pagina evenimentului… {rd.left}
              </div>
              <div className={styles.layout9} aria-hidden="true">
                <div className={styles.layout10} style={{ width: `${((rd.total - rd.left) / rd.total) * 100}%` }} />
              </div>
              <button
                type="button"
                onClick={rd.cancel}
                className={styles.button11}
              >
                Rămân aici
              </button>
            </div>
          )}
          {redirect && (spreCont || rd.cancelled) && (
            <a href="/#participanti" className={shared3['e3-cta'] + ' ' + styles.link12} data-css={"e3-cta"} >
              Vezi pagina evenimentului
            </a>
          )}

          <ButonReset peListaDeAsteptare={submittedAsWaitlist} onClick={resetForm} className={styles.reset} />
        </div>
      )}

      {phase === 'error' && (
        <div className={shared1['e3-reg-panel'] + ' ' + styles['e3-reg-panel-compact'] + ' ' + shared1['e3-reg-panel-err']} data-css={"e3-reg-panel e3-reg-panel-compact e3-reg-panel-err"}>
          <IconEroare />
          <div className={shared1['e3-reg-panel-title']} data-css={"e3-reg-panel-title"}>{TEXT_EROARE_TITLU}</div>
          <p className={shared1['e3-reg-panel-msg']} data-css={"e3-reg-panel-msg"}>
            {TEXT_EROARE_MESAJ}
          </p>
          <ButonReincearca
            onClick={() => reiaFormularul(reg)}
          />
        </div>
      )}
    </div>
  );
};
