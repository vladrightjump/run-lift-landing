import { useState } from 'react';
import { ComingSoon } from '../components/ComingSoon';
import { CommunityHome } from '../components/CommunityHome';
import { Landing } from '../components/Landing';
import { Toast } from '../../../shared/ui/Toast';
import { useToast } from '../../../shared/lib/useToast';
import { useCountdown } from '../../../shared/lib/useCountdown';
import { usePagePhase, previewParam } from '../../../shared/lib/usePagePhase';
import { useEventConfig, useEditionDates } from '../../../shared/lib/useEventConfig';
import { usePublicHomepage } from '../../../shared/lib/usePublicHomepage';

export const LandingPage = () => {
  const { showComingSoon: SHOW_COMING_SOON } = useEventConfig();
  const { LAUNCH_DATE, NEXT_EDITION_DATE } = useEditionDates();
  const { toast, hiding, showToast } = useToast();
  // La expirarea timerului de lansare (LAUNCH_DATE) ecranul comută singur de la
  // Coming Soon la landing-ul ediției curente — fără redeploy manual.
  const launch = useCountdown(LAUNCH_DATE);
  // În ziua cursei landing-ul mai comută o dată („cine vine") și încă o dată
  // (countdown spre următorul antrenament). Vezi `usePagePhase`.
  // Formularul de înscriere schimbă temporar URL-ul cât timp pagina rămâne montată.
  const [preview] = useState(previewParam);
  const phase = usePagePhase(preview);
  const racePreview = preview === 'soon' || preview === 'landing' || preview === 'next' || preview === 'leaderboard';
  const homepage = usePublicHomepage();
  const community = preview === 'group' || (!racePreview && homepage.homepageMode === 'community');
  const preLansare =
    preview === 'soon' || (!racePreview && SHOW_COMING_SOON && !launch.done);

  // Precedența: poarta de lansare e prima (cât timp ediția nu e încă anunțată,
  // nimic din ziua cursei nu are ce căuta pe ecran), fazele zilei după ea.
  // Până vin setările, fondul e deja cel al homepage-ului grupului, ca pagina să nu clipească din negru în alb.
  const ecran = !racePreview && !homepage.gata ? <div data-forma="linii" /> : community ? (
    <CommunityHome homepage={homepage} />
  ) : preLansare ? (
    <ComingSoon showToast={showToast} settings={homepage} />
  ) : phase === 'next' ? (
    <ComingSoon showToast={showToast} target={NEXT_EDITION_DATE} variant="next-session" settings={homepage} />
  ) : (
    <Landing mode={phase === 'leaderboard' ? 'leaderboard' : 'full'} settings={homepage} />
  );

  return (
    <>
      <Toast toast={toast} hiding={hiding} />
      {ecran}
    </>
  );
};
