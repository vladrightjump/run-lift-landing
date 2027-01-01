import { useCallback, useState } from 'react';

/**
 * Ce a scris omul în formularul de înscriere. Stă deasupra formularelor, ca să rămână când
 * ele se demontează (trimitere eșuată, fereastră închisă) și să fie același în amândouă.
 * Ce completează contul stă separat, dedesubt: urmează contul și nu devine scris de om.
 *
 * Numai în memorie: nu în stocare, în adresă sau în rapoarte. Un câmp lipsă din `scris` e neatins.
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

type DinCont = Pick<Ciorna, 'nume' | 'prenume' | 'email'>;

/** Ultima citire a contului conectat. Cu un loc deja luat, datele lui nu se mai arată. */
export type Cont = { id: string; areLoc: boolean; date: DinCont };

export const useCiorna = () => {
  const [scris, setScris] = useState<Ciorna>({});
  const [cont, puneContul] = useState<Cont>();

  const pune = <K extends keyof Ciorna>(nume: K, valoare: Ciorna[K]) =>
    setScris((prev) => ({ ...prev, [nume]: valoare }));

  /** Cine e conectat acum: datele altui cont sau de dinaintea deconectării se uită pe loc. */
  const urmeazaContul = useCallback(
    (id: string | null) => puneContul((prev) => (prev?.id === id ? prev : undefined)),
    []
  );

  const contAreLoc = !!cont?.areLoc;
  // Un câmp golit de om rămâne gol: `scris` îl acoperă pe cel din cont și când e ''.
  const ciorna: Ciorna = { ...(contAreLoc ? {} : cont?.date), ...scris };

  const goleste = () => {
    setScris({});
    puneContul(undefined);
  };

  return { ciorna, scris, contAreLoc, contEmail: cont?.date.email ?? '', pune, puneContul, urmeazaContul, goleste };
};
