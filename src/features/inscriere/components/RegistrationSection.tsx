import { profilesEnabled } from '../../../shared/lib/memberAccess';
import shared3 from '../../../shared/ui/PublicSurface.module.css';
import shared1 from '../../../shared/ui/PublicLayout.module.css';
import styles from './RegistrationSection.module.css';
import { useEventConfig, useEditionStrings } from '../../../shared/lib/useEventConfig';
import type { PublicStats } from '../data/api';
import type { useRegistration } from '../hooks/useRegistration';
import { useCountUp } from '../../../shared/lib/useCountUp';
import { LinkPolitica } from '../../confidentialitate';
import { AccountChoice, AccountActivation, AccountLink } from './AccountRegistration';
import { CampDataNasterii, CampInscriere, FormularInscriere, peSuprafata, useRevenireLaFormular } from './FormularInscriere';
import { SectionHead } from '../../../shared/ui/SectionHead';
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

type Props = {
  reg: ReturnType<typeof useRegistration>;
  stats: PublicStats | null;
  /** Numărul afișat al secțiunii — se schimbă când ordinea secțiunilor se schimbă. */
  num?: string;
};

/** Secțiunea „Înscriere": rezumat + formular / listă de așteptare / închis / loading / succes / eroare. */
export const RegistrationSection = ({ reg: comun, stats, num = '03' }: Props) => {
  const reg = peSuprafata(comun, 'sectiune');
  const config = useEventConfig();
  const TOTAL_SLOTS = config.slots.total;
  const { EVENT_SUMMARY_LINE, SUCCESS_SEE_YOU } = useEditionStrings();
  const {
    waitlistMode, waitlistLeft, slots, isSoldOut, isWaitlistFull, showForm, closedReason,
    phase, errors, confirmName, submittedAsWaitlist, ciorna, scrie, resetForm,
  } = reg;

  // Contorul urcă spre valoarea reală în loc să sară de la „–". `null` cât
  // timp statisticile n-au sosit, ca marcajul de gol să rămână.
  const remainingShown = useCountUp(stats ? slots.remaining : null);
  const { campEmail, reiaFormularul } = useRevenireLaFormular(reg);

  return (
    <section id="inscriere" className={shared1['e3-sec'] + ' ' + styles['e3-reg']} data-css={"e3-sec e3-reg"}>
      {/* Linia de sosire. Stă în secțiune, la marginea ei de sus, și nu depinde
          de ce vine înainte sau după: ordinea secțiunilor se schimbă din admin,
          iar înscrierea nu e neapărat ultima. */}
      <div className={styles['e3-finish']} data-css={"e3-finish"} aria-hidden="true">
        <span className={styles['e3-finish-band']} data-css={"e3-finish-band"} />
        <span className={styles['e3-finish-word']} data-css={"e3-finish-word"}>Finish</span>
      </div>
      <div className={shared1['e3-wrap']} data-css={"e3-wrap"}>
        <SectionHead num={num}>Înscriere</SectionHead>
        <div className={styles['e3-reg-grid']} data-css={"e3-reg-grid"}>
          <div className={styles['e3-reg-side']} data-css={"e3-reg-side"}>
            <p className={shared1['e3-lead'] + ' ' + styles['e3-reg-lead']} data-css={"e3-lead e3-reg-lead"}>
              {waitlistMode ? (
                <>
                  Locurile s-au epuizat, dar te poți pune pe <strong>lista de așteptare</strong>.
                  Au mai rămas{' '}
                  <strong>
                    {waitlistLeft} {waitlistLeft === 1 ? 'loc' : 'locuri'}
                  </strong>{' '}
                  pe listă.
                </>
              ) : (
                <>
                  Completează formularul și primești confirmarea pe email. <strong>Locuri limitate</strong>:
                  primul venit, primul servit.
                </>
              )}
            </p>
            <div data-reveal className={shared3['e3-card'] + ' ' + shared3['e3-spot'] + ' ' + styles['e3-reg-summary']} data-css={"e3-card e3-spot e3-reg-summary"}>
              <div className={styles['e3-reg-summary-title']} data-css={"e3-reg-summary-title"}>Pe scurt</div>
              <ul className={styles['e3-reg-summary-list']} data-css={"e3-reg-summary-list"}>
                {[EVENT_SUMMARY_LINE, ...config.texts.summary].map((item, i) => (
                  <li key={i}>{item}</li>
                ))}
              </ul>
            </div>
          </div>

          <div className={styles['e3-reg-main']} data-css={"e3-reg-main"}>
            <CutieLocuri dataCss="e3-reg-slots" contor={
              <>
                {/* Contorul respiră doar cât chiar mai sunt locuri puține.
                    Pe zero n-ar mai fi urgență, ci doar zgomot lângă mesajul
                    de „epuizat" de dedesubt. */}
                <span
                  className={[
                    shared1['e3-num'] + ' ' + styles['e3-reg-count'],
                    slots.remaining <= 3 ? styles['e3-reg-count-low'] : '',
                    stats && slots.remaining > 0 && slots.remaining <= 5 ? styles['e3-urgent'] : '',
                  ]
                    .filter(Boolean)
                    .join(' ')} data-css={[
                    'e3-num e3-reg-count',
                    slots.remaining <= 3 ? 'e3-reg-count-low' : '',
                    stats && slots.remaining > 0 && slots.remaining <= 5 ? 'e3-urgent' : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                >
                  {remainingShown ?? '–'} / {TOTAL_SLOTS}
                </span>
              </>
            }>
              <BaraLocuri total={TOTAL_SLOTS} ocupate={slots.occupied} animat />
              {isSoldOut && !isWaitlistFull && (
                <p className={styles['e3-reg-soldout']} data-css={"e3-reg-soldout"}>
                  Locurile s-au epuizat. Completează formularul și intri pe lista de așteptare. Te contactăm
                  imediat ce se eliberează un loc.
                </p>
              )}
            </CutieLocuri>

            {showForm && (
              <FormularInscriere reg={reg} className={styles['e3-reg-form']} dataCss="e3-reg-form">
                <div className={styles['e3-reg-fields']} data-css={"e3-reg-fields"}>
                  <CampInscriere reg={reg} nume="nume" />
                  <CampInscriere reg={reg} nume="prenume" />
                  <CampInscriere reg={reg} nume="telefon" />
                </div>
                <div className={styles['e3-reg-stack']} data-css={"e3-reg-stack"}>
                  <CampInscriere reg={reg} nume="email" campRef={campEmail} />
                  <CampDataNasterii reg={reg} />
                </div>
                <p className={styles['e3-reg-note']} data-css={"e3-reg-note"}>
                  Participanții trebuie să aibă minim 14 ani în ziua evenimentului. Stațiile și greutățile sunt
                  adaptate de antrenori la fața locului.
                </p>
                {profilesEnabled && <AccountChoice reg={reg} />}
                <BifaAcord eroare={errors.acord} bifat={!!ciorna.acord} onChange={(bifat) => scrie('acord', bifat)} />
                <ButonTrimite peListaDeAsteptare={waitlistMode} />
                <LinkPolitica />
              </FormularInscriere>
            )}

            {/* Închis (eveniment trecut / înscrieri închise / totul plin) */}
            {closedReason && (
              <PanouStare stare="inchis" inVedere={closedReason === 'full' && reg.trimisDin === reg.din} {...textInchis(closedReason)}>
                <LinkContact />
              </PanouStare>
            )}

            {phase === 'loading' && <PanouStare stare="asteapta" titlu={TEXT_INCARCARE} />}

            {/* Succes: ai trecut linia. Conturul portocaliu o spune. */}
            {phase === 'success' && (
              <PanouStare
                stare="reusit"
                titlu={<>{submittedAsWaitlist ? 'Ești pe lista de așteptare, ' : 'Te-ai înregistrat, '}{confirmName}!</>}
                mesaj={submittedAsWaitlist
                  ? TEXT_SUCCES_ASTEPTARE
                  : `Ți-am trimis un email de confirmare cu toate detaliile. ${SUCCESS_SEE_YOU}`}
              >
                {reg.activation && <AccountActivation activation={reg.activation} />}
                {reg.inAccount && <AccountLink />}
                {!submittedAsWaitlist && <ActiuniSucces config={config} />}
                <ButonReset peListaDeAsteptare={submittedAsWaitlist} onClick={resetForm} className={styles.actiune} />
              </PanouStare>
            )}

            {phase === 'error' && (
              <PanouEsec refuz={reg.refuz} onRevino={reiaFormularul} inVedere={reg.trimisDin === reg.din} className={styles.actiune} />
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
