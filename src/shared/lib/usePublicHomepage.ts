import { useEffect, useRef, useState } from 'react';
import { HOMEPAGE_IMPLICIT, loadPublicHomepage, type PublicHomepage } from './homepagePublic';
import { usePublicQuery } from './usePublicQuery';
export type HomepageState = PublicHomepage & { gata: boolean };

const pastreazaOrdinea = (afisat: PublicHomepage, raspuns: PublicHomepage): PublicHomepage => ({
  ...raspuns, trialFirst: afisat.trialFirst, ...(afisat.homepageMode && { homepageMode: afisat.homepageMode }),
});

/** După două secunde ordinea se fixează, iar celelalte setări se actualizează la răspuns. */
export function usePublicHomepage(enabled = true): HomepageState {
  const query = usePublicQuery('homepage', loadPublicHomepage, enabled);
  const [homepage, setHomepage] = useState<PublicHomepage>(HOMEPAGE_IMPLICIT);
  const [gata, setGata] = useState(false);
  const dupaLimita = useRef(false);
  const answered = useRef(false);
  useEffect(() => {
    if (!enabled) return;
    dupaLimita.current = false;
    const timer = window.setTimeout(() => {
      dupaLimita.current = true;
      if (!answered.current) setHomepage(previous => ({ ...previous, homepageMode: 'community' }));
      setGata(true);
    }, 2000);
    return () => window.clearTimeout(timer);
  }, [enabled]);
  useEffect(() => {
    if (!enabled) return;
    if (query.data) {
      answered.current = true;
      const nou = query.data.value;
      setHomepage(vechi => dupaLimita.current ? pastreazaOrdinea(vechi, nou) : nou);
      setGata(true);
    } else if (query.isError) {
      answered.current = true;
      setHomepage(previous => ({ ...previous, homepageMode: 'community' }));
      setGata(true);
    }
  }, [enabled, query.data, query.isError]);
  return { ...homepage, gata };
}
