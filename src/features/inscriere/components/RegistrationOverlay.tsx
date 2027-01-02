import { useEffect, useEffectEvent } from 'react';
import { useRouter } from '@tanstack/react-router';
import type { PublicStats } from '../data/api';
import type { useRegistration } from '../hooks/useRegistration';
import { useEditionStrings } from '../../../shared/lib/useEventConfig';
import { Button } from '../../../shared/ui/Button';
import { pazesteVerificarea } from '../../../shared/lib/turnstile';
import { RegistrationForm } from './RegistrationForm';
import styles from './RegistrationOverlay.module.css';

declare module '@tanstack/history' {
  interface HistoryState {
    inscriere?: boolean;
  }
}

/**
 * Formularul de înscriere ca overlay peste landing — pentru cine e deja pe site
 * și nu vrea să piardă pagina.
 *
 * Detalii care fac diferența:
 *  · URL propriu (`/inscriere`) prin masca routerului, deci butonul „back"
 *    închide overlay-ul, iar linkul e același ca cel din Instagram;
 *  · Esc / click pe fundal închid;
 *  · scroll-ul paginii de dedesubt e blocat cât timp overlay-ul e deschis;
 *  · după confirmare NU redirecționăm (suntem deja pe landing) — overlay-ul se
 *    închide singur după 3 secunde și rămâi la lista de participanți, dar orice
 *    interacțiune oprește închiderea (la fel ca `useSuccessRedirect` pe
 *    /inscriere), ca butoanele din confirmare să rămână apăsabile.
 */

type Props = {
  reg: ReturnType<typeof useRegistration>;
  stats: PublicStats | null;
  onClose: () => void;
};

const CLOSE_AFTER_SUCCESS_MS = 3000;

export const RegistrationOverlay = ({ reg, stats, onClose }: Props) => {
  const { EVENT_META } = useEditionStrings();
  const router = useRouter();
  const closeFromHistory = useEffectEvent(onClose);

  // URL + istoric: masca păstrează landing-ul montat, dar arată /inscriere.
  // La reload se deschide pagina de sine stătătoare, ca la acces direct.
  useEffect(() => {
    const prev = router.state.location;
    const previousHref = window.location.pathname + window.location.search;
    void router.navigate({
      to: prev.pathname,
      search: prev.search,
      state: { inscriere: true },
      mask: { to: '/inscriere', unmaskOnReload: true },
      resetScroll: false,
    });
    const onPop = () => closeFromHistory();
    window.addEventListener('popstate', onPop);
    return () => {
      window.removeEventListener('popstate', onPop);
      if (window.location.pathname === '/inscriere') {
        router.history.replace(previousHref, prev.state);
      }
    };
  }, [router]);

  // Închiderea, pe orice cale, renunță la verificarea cerută din fereastră.
  useEffect(() => pazesteVerificarea(), []);

  // Esc + blocarea scrollului de fundal.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [onClose]);

  // Confirmare afișată 3 secunde, apoi închidem și lăsăm utilizatorul la „Cine
  // vine". Orice atingere/tastă/scroll oprește numărătoarea: altfel i-am smulge
  // de sub deget butoanele „Adaugă în calendar" / „Distribuie" din confirmare.
  useEffect(() => {
    if (reg.phase !== 'success' || reg.activation) return;

    let cancelled = false;
    const stop = () => {
      cancelled = true;
      window.clearTimeout(id);
    };
    const id = window.setTimeout(() => {
      if (cancelled) return;
      onClose();
      window.location.hash = '#participanti';
    }, CLOSE_AFTER_SUCCESS_MS);

    const events = ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const;
    for (const ev of events) window.addEventListener(ev, stop, { passive: true });

    return () => {
      window.clearTimeout(id);
      for (const ev of events) window.removeEventListener(ev, stop);
    };
  }, [reg.phase, reg.activation, onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Înscriere"
      className={styles.fundal}
    >
      {/* Apăsarea pe fundal se ascultă pe foaie, nu pe elementul care se derulează: bara de derulare
          e a lui, iar o apăsare pe ea ar închide fereastra. */}
      <div
        className={styles.foaie}
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div className={styles.cutie}>
          <div className={styles.antet}>
            <div className={styles.titluri}>
              <span className={styles.titlu}>Înscrie-te</span>
              <span className={styles.detalii}>{EVENT_META}</span>
            </div>
            <Button variant="ghost" className={styles.inchide} data-css="e3-ghost" aria-label="Închide" onClick={onClose}>
              ✕
            </Button>
          </div>
          <RegistrationForm reg={reg} stats={stats} autoFocus />
        </div>
      </div>
    </div>
  );
};
