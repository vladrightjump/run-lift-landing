import { useCallback, useState } from 'react';

/**
 * Ce a scris omul în formularul de înscriere. Stă deasupra formularelor, ca să rămână când
 * ele se demontează (trimitere eșuată, fereastră închisă) și să fie același în amândouă.
 *
 * Numai în memorie: nu în stocare, în adresă sau în rapoarte. Un câmp lipsă e unul neatins.
 */
export type Ciorna = Partial<{
  nume: string;
  prenume: string;
  telefon: string;
  email: string;
  /** Cum e scrisă, `zz.ll.aaaa`, și neterminată. */
  dataNasterii: string;
  acord: boolean;
  /** Alegerea despre cont de la înscriere. */
  account: 'create' | 'guest';
}>;

export type DinCont = Pick<Ciorna, 'nume' | 'prenume' | 'email'>;

export const useCiorna = () => {
  const [ciorna, setCiorna] = useState<Ciorna>({});

  const pune = <K extends keyof Ciorna>(nume: K, valoare: Ciorna[K]) =>
    setCiorna((prev) => ({ ...prev, [nume]: valoare }));

  /** Datele contului intră doar în câmpurile neatinse: un câmp golit de om rămâne gol. */
  const completeaza = useCallback((cont: DinCont) => {
    const primite = Object.fromEntries(Object.entries(cont).filter(([, valoare]) => valoare));
    setCiorna((prev) => ({ ...primite, ...prev }));
  }, []);

  const goleste = () => setCiorna({});

  return { ciorna, pune, completeaza, goleste };
};
