import { useCallback, useRef, useState } from 'react';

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

export const TEXT_DECONECTAT = 'Te-am deconectat, scrie din nou datele.';

const DATE_DIN_CONT = ['nume', 'prenume', 'email'] as const;

/** `deconectat`: odată cu sesiunea au plecat din formular date pe care omul nu le scrisese el. */
type Stare = { scris: Ciorna; cont?: Cont; deconectat?: boolean };

const faraSesiune = ({ scris, cont, deconectat }: Stare): Stare => ({
  scris,
  deconectat: deconectat || (!!cont && !cont.areLoc && DATE_DIN_CONT.some((n) => !!cont.date[n] && scris[n] === undefined)),
});

export const useCiorna = () => {
  const [{ scris, cont, deconectat }, setStare] = useState<Stare>({ scris: {} });
  /** Numerele citirilor contului: ultima pornită și ultima care a răspuns. */
  const citiri = useRef({ pornita: 0, raspunsa: 0 });

  const pune = <K extends keyof Ciorna>(nume: K, valoare: Ciorna[K]) =>
    setStare((prev) => ({ ...prev, scris: { ...prev.scris, [nume]: valoare } }));

  /** Cine e conectat acum: datele altui cont sau de dinaintea deconectării se uită pe loc. */
  const urmeazaContul = useCallback(
    (id: string | null) =>
      setStare((prev) => {
        if (id === null) return prev.cont ? faraSesiune(prev) : prev;
        if (prev.cont?.id === id) return prev;
        return { scris: prev.scris };
      }),
    []
  );

  /**
   * Se cheamă înaintea unei citiri a contului și întoarce locul ei de răspuns (gol la eșec).
   * Pagina și fereastra citesc fiecare, deci un răspuns nu mai contează după unul mai nou.
   */
  const citireNoua = useCallback(() => {
    const aMea = ++citiri.current.pornita;
    return (citit?: Cont) => {
      if (aMea < citiri.current.raspunsa) return;
      citiri.current.raspunsa = aMea;
      if (citit) setStare((prev) => ({ scris: prev.scris, cont: citit }));
    };
  }, []);

  const contAreLoc = !!cont?.areLoc;
  // Un câmp golit de om rămâne gol: `scris` îl acoperă pe cel din cont și când e ''.
  const ciorna: Ciorna = { ...(contAreLoc ? {} : cont?.date), ...scris };

  const goleste = () => setStare({ scris: {} });

  return { ciorna, scris, contAreLoc, contEmail: cont?.date.email ?? '', deconectat: !!deconectat, pune, citireNoua, urmeazaContul, goleste };
};
