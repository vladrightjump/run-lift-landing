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

/** `golite`: câmpurile golite odată cu sesiunea, în care omul n-a scris încă. */
type Stare = { scris: Ciorna; cont?: Cont; golite?: (typeof DATE_DIN_CONT)[number][] };

const faraSesiune = ({ scris }: Stare, cont: Cont): Stare => ({
  scris,
  golite: cont.areLoc ? [] : DATE_DIN_CONT.filter((n) => !!cont.date[n] && scris[n] === undefined),
});

export const useCiorna = () => {
  const [{ scris, cont, golite }, setStare] = useState<Stare>({ scris: {} });
  /** Cine e conectat și numerele citirilor contului: ultima pornită și ultima reușită. */
  const citiri = useRef({ cine: null as string | null, pornita: 0, reusita: 0 });

  const pune = <K extends keyof Ciorna>(nume: K, valoare: Ciorna[K]) =>
    setStare((prev) => ({
      ...prev,
      scris: { ...prev.scris, [nume]: valoare },
      golite: valoare ? prev.golite?.filter((n) => n !== nume) : prev.golite,
    }));

  /** Cine e conectat acum: datele altui cont sau de dinaintea deconectării se uită pe loc. */
  const urmeazaContul = useCallback(
    (id: string | null) => {
      citiri.current.cine = id;
      setStare((prev) => {
        if (id === null) return prev.cont ? faraSesiune(prev, prev.cont) : prev;
        if (prev.cont?.id === id) return prev;
        return { scris: prev.scris };
      });
    },
    []
  );

  /**
   * Se cheamă înaintea unei citiri a contului și întoarce locul ei de răspuns; o citire picată
   * nu răspunde. Pagina și fereastra citesc fiecare, deci un răspuns nu contează dacă unul mai
   * nou a reușit sau dacă între timp e conectat altcineva.
   */
  const citireNoua = useCallback(() => {
    const aMea = ++citiri.current.pornita;
    return (citit: Cont) => {
      if (citit.id !== citiri.current.cine || aMea < citiri.current.reusita) return;
      citiri.current.reusita = aMea;
      setStare((prev) => ({ scris: prev.scris, cont: citit }));
    };
  }, []);

  const contAreLoc = !!cont?.areLoc;
  // Un câmp golit de om rămâne gol: `scris` îl acoperă pe cel din cont și când e ''.
  const ciorna: Ciorna = { ...(contAreLoc ? {} : cont?.date), ...scris };

  const goleste = () => setStare({ scris: {} });

  return { ciorna, scris, contAreLoc, contEmail: cont?.date.email ?? '', deconectat: !!golite?.length, pune, citireNoua, urmeazaContul, goleste };
};
