import { cuDe, dinCalendar } from '../../../shared/lib/formatare';
import { peLuni, saptamanile, type Zi } from '../../../shared/lib/prezente';
import { realizari } from '../../../shared/lib/realizari';
import type { Reguli } from '../../../shared/lib/reguliRealizari';

/** O ediție pe an nu cere un ecran în admin: următoarea se schimbă aici. */
const PERIOADA = { deLa: '2026-07-01', panaLa: '2026-12-31', dupa: '2027-01-01', ultimaZiInAcum: '2027-01-31' };
export const TITLU_REZUMAT = 'Iulie–decembrie 2026';
/** Sub atâtea antrenamente se spune doar câte au fost. */
const PRAG_INTREG = 10;

export interface Cifra { valoare: string; text: string }
/** `cifre`, cu totalul primul, lipsesc din varianta scurtă. Aceleași apar pe card și pe imagine. */
export interface Rezumat { total: number; cifre?: Cifra[] }

const numeLuna = dinCalendar({ month: 'long' });

/** Rezumatul lui, sau nimic dacă n-a venit deloc în perioadă. Fără reguli pornite, realizările lipsesc. */
export function rezumat(toate: Zi[], reguli?: Reguli): Rezumat | undefined {
  const zile = toate.filter((z) => z.date >= PERIOADA.deLa && z.date <= PERIOADA.panaLa);
  const total = zile.filter((z) => z.came).length;
  if (!total) return undefined;
  if (total < PRAG_INTREG) return { total };

  // Lunile vin cu cea mai nouă întâi, deci la egalitate rămâne ea.
  const luna = peLuni(zile, Infinity).reduce((plina, l) => l.venite > plina.venite ? l : plina);
  let serie = 0;
  let maxim = 0;
  for (const { venit } of saptamanile(zile)) {
    serie = venit ? serie + 1 : 0;
    maxim = Math.max(maxim, serie);
  }
  // Ziua de după perioadă: abia atunci se obține „Toată luna decembrie”.
  const reusite = reguli?.active ? realizari(zile, PERIOADA.dupa, reguli).obtinute.length : undefined;
  return {
    total,
    cifre: [
      { valoare: String(total), text: 'antrenamente' },
      { valoare: numeLuna(luna.luna + '-01'), text: `luna cea mai plină, cu ${luna.venite === 1 ? 'un antrenament' : cuDe(luna.venite, 'antrenamente')}` },
      { valoare: String(maxim), text: maxim === 1 ? 'săptămână la rând, cel mai mult' : 'săptămâni la rând, cel mai mult' },
      ...(reusite === undefined ? [] : [{ valoare: String(reusite), text: reusite === 1 ? 'realizare' : 'realizări' }]),
    ],
  };
}

/** În ianuarie stă primul în Acum; după aceea, în Progres. */
export const inAcum = (azi: string) => azi <= PERIOADA.ultimaZiInAcum;
