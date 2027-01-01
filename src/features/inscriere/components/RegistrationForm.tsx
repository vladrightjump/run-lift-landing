import { profilesEnabled } from '../../../shared/lib/memberAccess';
import styles from './RegistrationForm.module.css';
import { useEffect, useRef } from 'react';
import { useEventConfig, useEditionStrings } from '../../../shared/lib/useEventConfig';
import { Button } from '../../../shared/ui/Button';
import { LinkPolitica } from '../../confidentialitate';
import type { PublicStats } from '../data/api';
import type { useRegistration } from '../hooks/useRegistration';
import { markJustSignedUp } from '../lib/justSignedUp';
import { useSuccessRedirect } from '../hooks/useSuccessRedirect';
import { AccountChoice, AccountActivation, AccountLink } from './AccountRegistration';
import { CampDataNasterii, CampInscriere, FormularInscriere, peSuprafata, useRevenireLaFormular } from './FormularInscriere';
import {
  ActiuniSucces,
  BaraLocuri,
  BifaAcord,
  ButonReset,
  ButonTrimite,
  CutieLocuri,
  LinkContact,
  PanouEsec,
  PanouStare,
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

export const RegistrationForm = ({ reg: comun, stats, redirect = false, footerSlot, autoFocus = false }: Props) => {
  const reg = peSuprafata(comun, 'formular');
  const config = useEventConfig();
  const TOTAL_SLOTS = config.slots.total;
  const { EVENT_SUMMARY_LINE, SUCCESS_SEE_YOU } = useEditionStrings();
  const {
    waitlistMode, waitlistLeft, slots, isSoldOut, isWaitlistFull, showForm, closedReason,
    phase, errors, confirmName, submittedAsWaitlist, ciorna, scrie, resetForm,
  } = reg;

  const firstFieldRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (autoFocus && showForm) firstFieldRef.current?.focus({ preventScroll: true });
  }, [autoFocus, showForm]);
  const { campEmail, reiaFormularul } = useRevenireLaFormular(reg);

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
    <div className={styles.coloana}>
      <CutieLocuri contor={
        <span className={slots.remaining <= 3 ? `${styles.ramase} ${styles.putine}` : styles.ramase}>
          {stats ? slots.remaining : '–'} / {TOTAL_SLOTS}
        </span>
      }>
        <BaraLocuri total={TOTAL_SLOTS} ocupate={slots.occupied} animat={false} />
        {isSoldOut && !isWaitlistFull && (
          <p className={styles.epuizat}>
            Locurile s-au epuizat. Completează formularul și intri pe lista de așteptare
            ({waitlistLeft} {waitlistLeft === 1 ? 'loc' : 'locuri'} rămase).
          </p>
        )}
      </CutieLocuri>

      {showForm && (
        <FormularInscriere reg={reg} className={styles.formular}>
          <CampInscriere reg={reg} nume="nume" campRef={firstFieldRef} />
          <CampInscriere reg={reg} nume="prenume" />
          <CampInscriere reg={reg} nume="telefon" inputMode="tel" />
          <CampInscriere reg={reg} nume="email" inputMode="email" campRef={campEmail} />

          <CampDataNasterii reg={reg} hint="Minim 14 ani în ziua evenimentului." />

          {profilesEnabled && <AccountChoice reg={reg} />}
          <BifaAcord eroare={errors.acord} bifat={!!ciorna.acord} onChange={(bifat) => scrie('acord', bifat)} />

          <ButonTrimite peListaDeAsteptare={waitlistMode} />
          <LinkPolitica />
          <p className={styles.nota}>
            Primești confirmarea pe email imediat. {EVENT_SUMMARY_LINE}
          </p>
          {footerSlot}
        </FormularInscriere>
      )}

      {closedReason && (
        <PanouStare stare="inchis" compact inVedere={closedReason === 'full' && reg.trimisDin === reg.din} {...textInchis(closedReason)}>
          <LinkContact size="small" />
        </PanouStare>
      )}

      {phase === 'loading' && <PanouStare stare="asteapta" titlu={TEXT_INCARCARE} />}

      {phase === 'success' && (
        <PanouStare
          stare="reusit"
          compact
          titlu={<>{submittedAsWaitlist ? 'Ești pe lista de așteptare, ' : 'Te-ai înscris, '}{confirmName}!</>}
          mesaj={submittedAsWaitlist
            ? TEXT_SUCCES_ASTEPTARE
            : `Locul ${slots.occupied} din ${TOTAL_SLOTS}. Ți-am trimis emailul de confirmare cu toate detaliile. ${SUCCESS_SEE_YOU}`}
        >
          {reg.activation && <AccountActivation activation={reg.activation} />}
          {reg.inAccount && <AccountLink />}
          {!submittedAsWaitlist && <ActiuniSucces config={config} />}

          {/* Numărătoare inversă spre pagina evenimentului — orice atingere o oprește. */}
          {redirect && !spreCont && !rd.cancelled && (
            <div className={styles.intoarcere}>
              <div className={styles['intoarcere-text']}>
                Te ducem la pagina evenimentului… {rd.left}
              </div>
              <div className={styles['intoarcere-bara']} aria-hidden="true">
                <div className={styles['intoarcere-plin']} style={{ width: `${((rd.total - rd.left) / rd.total) * 100}%` }} />
              </div>
              <button type="button" onClick={rd.cancel} className={styles.ramai}>
                Rămân aici
              </button>
            </div>
          )}
          {redirect && (spreCont || rd.cancelled) && (
            <Button href="/#participanti" size="small" data-css="e3-cta">
              Vezi pagina evenimentului
            </Button>
          )}

          <ButonReset peListaDeAsteptare={submittedAsWaitlist} onClick={resetForm} />
        </PanouStare>
      )}

      {phase === 'error' && (
        <PanouEsec compact refuz={reg.refuz} onRevino={reiaFormularul} inVedere={reg.trimisDin === reg.din} />
      )}
    </div>
  );
};
