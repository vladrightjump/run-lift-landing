import { useCallback, useEffect, useRef, useState } from 'react';

const linistit = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? true;

/** Ora de sub lupă. La altă zi (altă `cheie`) lupa alunecă până la ora potrivită ei; cât ziua e aceeași, rămâne unde a lăsat-o omul. */
export function useLupa(cheie: string, tinta: number) {
  const [ora, setOra] = useState(0.5);
  const acum = useRef(ora);
  const cadru = useRef(0);
  const asezata = useRef<string>(undefined);
  const scrie = useCallback((h: number) => { acum.current = h; setOra(h); }, []);
  const muta = useCallback((h: number) => { cancelAnimationFrame(cadru.current); scrie(h); }, [scrie]);
  useEffect(() => {
    if (asezata.current === cheie) return;
    asezata.current = cheie;
    cancelAnimationFrame(cadru.current);
    const de = acum.current;
    // Cu mișcarea redusă ajunge acolo dintr-un singur cadru.
    const durata = linistit() ? 0 : 900;
    let start: number | undefined;
    const pas = (t: number) => {
      start ??= t;
      const p = durata ? Math.min(1, (t - start) / durata) : 1;
      scrie(de + (tinta - de) * (1 - (1 - p) ** 3));
      if (p < 1) cadru.current = requestAnimationFrame(pas);
    };
    cadru.current = requestAnimationFrame(pas);
  }, [cheie, tinta, scrie]);
  useEffect(() => () => { cancelAnimationFrame(cadru.current); asezata.current = undefined; }, []);
  return [ora, muta] as const;
}
