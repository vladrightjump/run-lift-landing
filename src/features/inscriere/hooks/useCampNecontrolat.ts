import { useLayoutEffect, useRef, type RefObject } from 'react';

/**
 * Leagă un câmp de ciornă fără să-l controleze: în el se scrie doar când valoarea din ciornă
 * se schimbă, nu la fiecare randare. Astfel o valoare pusă fără eveniment de scriere (unele
 * completări automate) rămâne în câmp și pleacă la trimitere.
 *
 * `deOm`: valoarea nouă e scrisă de om și acoperă orice. Altfel (vine din cont sau pleacă
 * odată cu el) atinge doar un câmp în care stă ce am pus tot noi.
 *
 * Câmpul primește și `defaultValue` / `defaultChecked`, pentru momentul montării.
 */
export const useCampNecontrolat = <P extends 'value' | 'checked'>(
  proprietate: P,
  valoare: HTMLInputElement[P],
  deOm = true,
  refExtern?: RefObject<HTMLInputElement | null>
) => {
  const refPropriu = useRef<HTMLInputElement>(null);
  const ref = refExtern ?? refPropriu;
  const pusa = useRef(valoare);
  useLayoutEffect(() => {
    const camp = ref.current;
    if (camp && camp[proprietate] !== valoare && (deOm || camp[proprietate] === pusa.current)) {
      camp[proprietate] = valoare;
    }
    pusa.current = valoare;
  }, [ref, proprietate, valoare, deOm]);
  return ref;
};
