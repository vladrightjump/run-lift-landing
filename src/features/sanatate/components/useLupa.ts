import { useCallback, useEffect, useRef, useState } from 'react';

const linistit = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? true;

/** Ora de sub lupă. La altă zi (altă `cheie`) lupa alunecă până la ora potrivită ei. */
export function useLupa(cheie: string, tinta: number) {
  const [ora, setOra] = useState(0.5);
  const acum = useRef(ora);
  const cadru = useRef(0);
  const scrie = (h: number) => { acum.current = h; setOra(h); };
  const muta = useCallback((h: number) => { cancelAnimationFrame(cadru.current); scrie(h); }, []);
  const spre = useRef(tinta);
  useEffect(() => { spre.current = tinta; }, [tinta]);
  useEffect(() => {
    const de = acum.current, la = spre.current;
    if (linistit()) { scrie(la); return; }
    let start: number | undefined;
    const pas = (t: number) => {
      start ??= t;
      const p = Math.min(1, (t - start) / 900);
      scrie(de + (la - de) * (1 - (1 - p) ** 3));
      if (p < 1) cadru.current = requestAnimationFrame(pas);
    };
    cadru.current = requestAnimationFrame(pas);
    return () => cancelAnimationFrame(cadru.current);
  }, [cheie]);
  return [ora, muta] as const;
}
