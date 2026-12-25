import { useEffect, useRef, useState, type RefObject } from 'react';

/** Omul a cerut mai puțină mișcare, sau browserul nu poate spune când ajunge ceva pe ecran. */
const faraMiscare = () => !('IntersectionObserver' in window) || !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** `aparut` devine adevărat când secțiunea urcă în ecran și rămâne așa; fără mișcare e adevărat de la început. */
export function useAparut<T extends HTMLElement>() {
  const loc = useRef<T>(null);
  const [aparut, setAparut] = useState(faraMiscare);
  useEffect(() => {
    if (aparut) return;
    const ochi = new IntersectionObserver(([e]) => { if (e.isIntersecting) setAparut(true); }, { rootMargin: '0px 0px -22% 0px' });
    ochi.observe(loc.current!);
    return () => ochi.disconnect();
  }, [aparut]);
  return { loc, aparut };
}

/** Cheamă `pas` o dată la început și apoi cel mult o dată pe cadru, cât se derulează pagina. `pas` stă în afara componentei. */
export function useLaDerulare<T extends HTMLElement>(loc: RefObject<T | null>, pas: (element: T) => void) {
  useEffect(() => {
    if (faraMiscare()) return;
    let cadru = 0;
    const acum = () => { cadru = 0; if (loc.current) pas(loc.current); };
    const cere = () => { cadru ||= requestAnimationFrame(acum); };
    acum();
    window.addEventListener('scroll', cere, { passive: true });
    window.addEventListener('resize', cere);
    return () => {
      cancelAnimationFrame(cadru);
      window.removeEventListener('scroll', cere);
      window.removeEventListener('resize', cere);
    };
  }, [loc, pas]);
}

export const intre01 = (x: number) => Math.min(1, Math.max(0, x));

/** Cât derulezi, animațiile coloanelor din `loc` merg mai repede, apoi revin la mersul lor. */
export function useViteza<T extends HTMLElement>(loc: RefObject<T | null>) {
  useEffect(() => {
    if (faraMiscare()) return;
    let y = window.scrollY, viteza = 0, cadru = 0;
    const pas = () => {
      viteza += (window.scrollY - y - viteza) * 0.25;
      y = window.scrollY;
      const merge = Math.abs(viteza) > 0.3;
      for (const coloana of loc.current?.children ?? []) for (const a of coloana.getAnimations()) a.playbackRate = merge ? Math.min(9, 1 + Math.abs(viteza) * 0.22) : 1;
      cadru = merge ? requestAnimationFrame(pas) : 0;
    };
    const cere = () => { cadru ||= requestAnimationFrame(pas); };
    window.addEventListener('scroll', cere, { passive: true });
    return () => { cancelAnimationFrame(cadru); window.removeEventListener('scroll', cere); };
  }, [loc]);
}
