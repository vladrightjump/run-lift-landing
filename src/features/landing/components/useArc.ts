import { useCallback, useEffect, useRef, useState } from 'react';

const linistit = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? true;

/**
 * Locul lupei pe un inel cu `tur` unități. Alunecă singură, cu arc și pe drumul scurt, până la
 * `tinta`; cât o ține degetul (`trage`), stă unde e dusă, iar `lasa` o trimite înapoi la țintă.
 */
export function useArc(tinta: number, tur: number) {
  const [loc, setLoc] = useState(tinta);
  const acum = useRef(tinta), cadru = useRef(0), tinuta = useRef(false);
  const scrie = useCallback((x: number) => { acum.current = x; setLoc(x); }, []);
  const mergi = useCallback(() => {
    cancelAnimationFrame(cadru.current);
    const la = tinta + Math.round((acum.current - tinta) / tur) * tur;
    if (linistit()) { scrie(la); return; }
    let viteza = 0, inainte = performance.now();
    const pas = (t: number) => {
      const dt = Math.min(0.032, Math.max(0, t - inainte) / 1000), x = acum.current;
      inainte = t;
      viteza += ((la - x) * 170 - viteza * 19) * dt;
      const gata = Math.abs(la - x) < 0.001 && Math.abs(viteza) < 0.01;
      scrie(gata ? la : x + viteza * dt);
      if (!gata) cadru.current = requestAnimationFrame(pas);
    };
    cadru.current = requestAnimationFrame(pas);
  }, [tinta, tur, scrie]);
  useEffect(() => {
    if (!tinuta.current && acum.current !== tinta) mergi();
    return () => cancelAnimationFrame(cadru.current);
  }, [tinta, mergi]);
  const trage = (x: number) => { tinuta.current = true; cancelAnimationFrame(cadru.current); scrie(x); };
  const lasa = () => { if (tinuta.current) { tinuta.current = false; mergi(); } };
  return { loc, trage, lasa };
}
