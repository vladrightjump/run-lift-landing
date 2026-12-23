import shared3 from '../../../shared/ui/PublicControls.module.css';
import shared1 from '../../../shared/ui/PublicSurface.module.css';
import { useEffect, useState } from 'react';
import {
  useEventConfig,
  useEditionStrings,
  useEditionDates,
  useEventConfigSettled,
} from '../../../shared/lib/useEventConfig';
import { useCountdown } from '../../../shared/lib/useCountdown';
import { usePagePhase } from '../../../shared/lib/usePagePhase';
import { useStats } from '../hooks/useStats';
import { useNow } from '../../../shared/lib/useNow';
import { useRegistration } from '../hooks/useRegistration';
import { useToast } from '../../../shared/lib/useToast';
import { Toast } from '../../../shared/ui/Toast';
import { RegistrationForm } from '../components/RegistrationForm';
import styles from './InscrierePage.module.css';

/**
 * `/inscriere` — pagina „un singur link": doar formularul, cu strictul necesar de
 * context (countdown, locuri, dată/locație). E linkul de pus în bio-ul de
 * Instagram, în story și în WhatsApp: se deschide direct pe primul câmp, fără
 * scroll și fără să treci prin hero + format + locație.
 *
 * Aceleași hookuri ca landing-ul (`useStats`, `useRegistration`) — deci aceleași
 * validări, aceeași listă de așteptare, același email de confirmare.
 */

const SUMMARY_ITEMS = [
  'Stațiile și greutățile se adaptează nivelului tău',
  'Deschis oricui, indiferent de nivel',
  'Adu cu tine: apă pentru hidratare și bună dispoziție',
];

export const InscrierePage = () => {
  const { showComingSoon: SHOW_COMING_SOON, eventName } = useEventConfig();
  const { EVENT_META, EVENT_START_TIME } = useEditionStrings();
  const { EVENT_DATE, LAUNCH_DATE } = useEditionDates();
  const cd = useCountdown(EVENT_DATE);
  const launch = useCountdown(LAUNCH_DATE);
  const phase = usePagePhase();
  const { stats } = useStats();
  const now = useNow(30_000);
  const [openSummary, setOpenSummary] = useState(false);

  // Aceeași poartă ca în `App.tsx`: cât timp landing-ul e ascuns în spatele
  // Coming Soon, /inscriere nu are voie să servească formularul pe ușa din dos.
  // Azi e inertă (showComingSoon: false), dar la o ediție viitoare care repune
  // poarta, linkul direct ar scurge înscrierile înainte de lansare.
  const comingSoon = SHOW_COMING_SOON && !launch.done;
  // După ce se termină cursa, teaserul pentru următorul antrenament trăiește
  // într-un singur loc — homepage-ul. Linkul direct trimite acolo.
  //
  // Atenție: NU redirectăm în faza „leaderboard". Homepage-ul ascunde formularul
  // cu o oră înainte de start, dar linkul direct rămâne viu până la deadline-ul
  // real (07:00) — e linkul de dat la fața locului. Îl închide `useRegistration`,
  // pe deadline, nu faza.
  const dupaCursa = phase === 'next';
  // Redirectul e ireversibil, deci așteaptă configul live: un instantaneu de build
  // rămas pe ediția trecută ar vedea „după cursă" și ar trimite pe toți acasă.
  const settled = useEventConfigSettled();
  const deRedirectat = comingSoon || dupaCursa;
  const redirect = deRedirectat && settled;
  useEffect(() => {
    if (redirect) window.location.replace('/');
  }, [redirect]);

  const { toast, hiding, showToast } = useToast();
  const reg = useRegistration({ stats, now, showToast });

  // Ieșirea stă DUPĂ toate hookurile, ca ordinea lor să nu se schimbe între
  // randări (regulile hookurilor). Redirectul de mai sus face restul.
  // Nici formularul nu apare cât timp verdictul e în așteptare: s-ar putea să fie închis.
  if (deRedirectat) return null;

  return (
    <div className={shared1['e3-root']} data-css={"e3-root"}>
      <Toast toast={toast} hiding={hiding} />

      {/* Antet compact: brand + countdown pe un rând. Fără nav, fără CTA — ești deja aici. */}
      <header className={styles.antet}>
        <a href="/" className={styles.marca}>
          <div className={styles.sigla}>RL</div>
          <span className={styles.nume}>Run + Lift</span>
        </a>
        <div className={styles.ramas} role="timer" aria-label="Timp rămas până la start">
          <span className={styles['ramas-eticheta']}>Start în</span>
          <span className={styles['ramas-timp']}>
            {cd.zile}z {cd.ore}h {cd.minute}m
          </span>
        </div>
      </header>

      <main className={styles.continut}>
        <div className={styles.introducere}>
          <h1 className={styles['e3-page-title']} data-css={"e3-page-title"}>Înscrie-te</h1>
          <p className={styles.detalii}>
            {EVENT_META} · ora {EVENT_START_TIME}. Completezi 5 câmpuri și primești confirmarea pe email.
          </p>
        </div>

        <RegistrationForm
          reg={reg}
          stats={stats}
          redirect
          autoFocus
          footerSlot={
            <div className={styles.subsol}>
              <button
                type="button"
                onClick={() => setOpenSummary((v) => !v)}
                aria-expanded={openSummary}
                className={styles.comutator}
              >
                Pe scurt: {eventName}
                <span className={styles.semn}>{openSummary ? '–' : '+'}</span>
              </button>
              {openSummary && (
                <ul className={styles.rezumat}>
                  {SUMMARY_ITEMS.map((item) => (
                    <li key={item}>
                      <span className={styles.sageata}>→</span>
                      {item}
                    </li>
                  ))}
                </ul>
              )}
              <a href="/" className={shared3['e3-link'] + ' ' + styles.inapoi} data-css={"e3-link"} >
                Vezi tot despre eveniment →
              </a>
            </div>
          }
        />
      </main>
    </div>
  );
};
