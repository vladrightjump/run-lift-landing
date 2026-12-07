import shared2 from '../../../shared/ui/PublicMotion.module.css';
import shared1 from '../../../shared/ui/PublicSurface.module.css';
import styles from './Landing.module.css';
import { usePublicTrial } from '../../trial';
import { TrialTraining } from '../../trial';
import { CardAntrenament } from '../../antrenament';
import { useEffect, useRef, useState } from 'react';
import { useEventConfig, useEditionDates } from '../../../shared/lib/useEventConfig';
import { useCountdown } from '../../../shared/lib/useCountdown';
import { useStats } from '../../inscriere';
import { useNow } from '../../../shared/lib/useNow';
import { usePublicHomepage, type HomepageState } from '../../../shared/lib/usePublicHomepage';
import { useRegistration } from '../../inscriere';
import { useScrollReveal } from '../../../shared/lib/useScrollReveal';
import { useSpotlight } from '../../../shared/lib/useSpotlight';
import { useMagnetic } from '../../../shared/lib/useMagnetic';
import { formatRoDate } from '../../../shared/content/format';
import { firstVisitHref, initialPageBlocks, isEditorialBlock } from '../../../shared/content/sitePages';
import { EditorialPageBlock } from '../../../shared/ui/EditorialPageBlock';
import type { ToastKind } from '../../../shared/lib/useToast';
import { TopBar } from './TopBar';
import { Hero } from './Hero';
import { Marquee } from '../../../shared/ui/Marquee';
import { FormatSection } from './FormatSection';
import { VenueSection } from './VenueSection';
import { RegistrationSection } from '../../inscriere';
import { RegistrationOverlay } from '../../inscriere';
import { SignupBanner } from './SignupBanner';
import { ParticipantsSection } from './ParticipantsSection';
import { ReelsSection } from './ReelsSection';
import { useTrainingReels } from '../../reels';
import { Footer } from './Footer';

type Props = {
  /**
   * `full` (implicit) — landing-ul complet, cu înscriere.
   * `leaderboard` — fereastra din ziua cursei: fără nicio cale spre formular,
   * cu „cine vine" mutat imediat sub hero. Vezi `usePagePhase`.
   */
  mode?: 'full' | 'leaderboard';
  settings?: HomepageState;
};

/**
 * Landing-ul ediției curente („Hyrox Trial"). Compozitor subțire: leagă hookurile
 * (countdown, stats, timp, înscriere) și randează secțiunile. Logica de înscriere
 * stă în `useRegistration`; fiecare secțiune într-un fișier din `landing/`.
 */
export const Landing = ({ mode = 'full', settings }: Props) => {
  const trial = usePublicTrial();
  const ownSettings = usePublicHomepage(settings === undefined);
  const homepage = settings ?? ownSettings;
  const lista = mode === 'leaderboard';
  const continutGata = lista || homepage.gata;
  const config = useEventConfig();
  const { layout } = config;
  const { EVENT_DATE } = useEditionDates();
  // Banda de sub hero: pasul cursei plus datele care contează. Toate vin din
  // configul publicat, deci se schimbă odată cu ediția, fără atingeri în cod.
  // Pe ziua cursei scoatem numărul de locuri — nu mai e nimic de rezervat.
  const marquee = [
    'Run',
    'Lift',
    'Repeat',
    formatRoDate(config.start),
    config.venue.name,
    ...(lista ? [] : [`${config.slots.total} de locuri`]),
  ];
  const reels = useTrainingReels();
  const sectiuni = homepage.pages?.event ?? initialPageBlocks('event', layout);
  // Secțiunea Instagram nu ocupă un număr când nu are clipuri disponibile.
  const sectiuniVizibile = sectiuni.filter(
    (bloc) => bloc.visible && (bloc.kind !== 'reels' || reels.length > 0)
  );
  const signupHref = sectiuniVizibile.some((bloc) => bloc.kind === 'registration') ? '#inscriere' : '/inscriere';
  const cd = useCountdown(EVENT_DATE);
  const { stats } = useStats();
  const now = useNow(30_000);
  // Secțiunile de sub fold intră cu fade-up în cascadă, nu dintr-odată.
  useScrollReveal(continutGata);
  // Haloul care urmărește cursorul peste carduri.
  useSpotlight();
  // CTA-urile mari se lasă atrase de cursor.
  useMagnetic();

  // Toast propriu (vizual specific landing-ului). showToast e dat înscrierii.
  // Formularul ca overlay: CTA-urile îl deschid pe loc, fără să piardă pagina.
  const [overlay, setOverlay] = useState(false);

  const [toast, setToast] = useState<{ kind: ToastKind; msg: string } | null>(null);
  const toastTimerRef = useRef<number | undefined>(undefined);
  const showToast = (kind: ToastKind, msg: string) => {
    window.clearTimeout(toastTimerRef.current);
    setToast({ kind, msg });
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3500);
  };
  useEffect(() => () => window.clearTimeout(toastTimerRef.current), []);

  const reg = useRegistration({ stats, now, showToast });
  let numarSectiune = 0;

  return (
    <div className={`${shared1['e3-root']} ${styles.root}`} data-css="e3-root">
      {/* Firul de progres al paginii. Decorativ — scroll-ul e deja indicat de
          bara nativă; aici doar dublează, în culoarea brandului. */}
      <div className={shared2['e3-progress']} data-css={"e3-progress"} aria-hidden="true" />
      {toast && (
        <div role="status" className={(toast.kind === 'error' ? styles['e3-toast'] + ' ' + styles['e3-toast-err'] : styles['e3-toast'])} data-css={(toast.kind === 'error' ? "e3-toast e3-toast-err" : "e3-toast")}>
          <span className={styles['e3-toast-mark']} data-css={"e3-toast-mark"} aria-hidden="true">{toast.kind === 'error' ? '!' : '✓'}</span>
          {toast.msg}
        </div>
      )}

      <SignupBanner />
      <TopBar cd={cd} onInscrie={lista ? undefined : () => setOverlay(true)} showCta={!lista} />
      <Hero
        trialHref={trial ? '#prima-proba' : firstVisitHref(homepage.pages?.about)}
        onInscrie={lista ? undefined : () => setOverlay(true)}
        showCta={!lista}
        showGiveaway={homepage.giveawayVisible}
      />
      <Marquee items={marquee} />
      {!lista && <TrialTraining config={trial} />}
      {lista ? (
        // În fereastra de dinaintea startului singurul lucru care contează e
        // cine vine — formatul și locația rămân dedesubt, pentru cine tocmai
        // deschide harta în drum spre Valea Morilor.
        //
        // Aranjarea de aici NU e configurabilă, deliberat: în dimineața cursei
        // pagina răspunde la o singură întrebare, iar asta nu e a organizatorului
        // de rearanjat în acel moment.
        <>
          {/* Numerele urmează ordinea de pe ecran, nu ordinea din modul complet. */}
          <ParticipantsSection stats={stats} canSignUp={false} num="01" />
          <FormatSection num="02" />
          <VenueSection num="03" />
        </>
      ) : (
        continutGata && sectiuniVizibile.map((bloc) => {
          if (isEditorialBlock(bloc)) return <EditorialPageBlock key={`editorial/${bloc.id}`} block={bloc} />;
          if (bloc.kind === 'training-card') return <CardAntrenament key={bloc.id} label="Antrenamentul grupului" />;
          const num = String(++numarSectiune).padStart(2, '0');
          const key = bloc.kind;
          switch (key) {
            case 'format':
              return <FormatSection key={key} num={num} />;
            case 'venue':
              return <VenueSection key={key} num={num} />;
            case 'registration':
              return <RegistrationSection key={key} reg={reg} stats={stats} num={num} />;
            case 'participants':
              return <ParticipantsSection key={key} stats={stats} num={num} signupHref={signupHref} />;
            case 'reels':
              return <ReelsSection key={key} num={num} reels={reels} />;
          }
        })
      )}
      {lista && <TrialTraining config={trial} />}
      {continutGata && <Footer />}
      {!lista && overlay && (
        <RegistrationOverlay reg={reg} stats={stats} onClose={() => setOverlay(false)} />
      )}
    </div>
  );
};
