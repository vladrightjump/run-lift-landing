import { useState } from 'react';
import { proaspete, type Obtinuta } from '../../../shared/lib/realizari';
import { Insigna } from '../../../shared/ui/Insigna';
import { Notificare } from '../../../shared/ui/Notificare';
import styles from './Felicitare.module.css';

/** Ce a închis omul, pe dispozitivul lui. Fără stocare (mod privat), felicitarea revine la următoarea deschidere. */
const cheie = (cont: string) => `runlift-felicitari:${cont}`;
const citeste = (cont: string): string[] => {
  try {
    const inchise: unknown = JSON.parse(localStorage.getItem(cheie(cont)) ?? '[]');
    return Array.isArray(inchise) ? inchise.filter((id) => typeof id === 'string') : [];
  } catch {
    return [];
  }
};
const scrie = (cont: string, inchise: string[]) => {
  try {
    localStorage.setItem(cheie(cont), JSON.stringify(inchise));
  } catch {
    // Rămâne închisă cât stă pagina deschisă.
  }
};

/** Felicitarea pentru realizările noi, deasupra taburilor. Stă până o închide omul sau merge să le vadă. */
export function Felicitare({ cont, prenume, obtinute, azi, vezi, inchisa }: {
  cont: string; prenume: string; obtinute: Obtinuta[]; azi: string;
  /** Duce la lista din Progres. */
  vezi: () => void;
  /** După închidere, ca focusul să aibă unde merge. */
  inchisa: () => void;
}) {
  const [inchise, setInchise] = useState(() => citeste(cont));
  const noi = proaspete(obtinute, azi, inchise);
  if (!noi.length) return null;
  const inchide = () => {
    // Cele mai vechi de 35 de zile nu mai apar oricum, deci lista nu crește.
    const vazute = proaspete(obtinute, azi).map((r) => r.id);
    scrie(cont, vazute);
    setInchise(vazute);
  };
  const restul = noi.length - 1;
  return <section className={styles.felicitare} aria-label="Felicitări" data-css="felicitare">
    <Notificare titlu={prenume ? `Felicitări, ${prenume}!` : 'Felicitări!'}
      detaliu={<>{noi[0].urare}{restul > 0 && ` Și încă ${restul === 1 ? 'o realizare nouă' : `${restul} realizări noi`}.`}</>}
      insigna={<Insigna realizare={noi[0]} obtinuta noua />}
      actiune={{ eticheta: 'Vezi realizările', onAlege: () => { inchide(); vezi(); } }}
      onInchide={() => { inchide(); inchisa(); }} />
  </section>;
}
