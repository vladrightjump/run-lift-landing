import { dinCalendar } from '../../../shared/lib/formatare';

export const ziCuAn = dinCalendar({ day: 'numeric', month: 'short', year: 'numeric' });
export const lunaCuAn = dinCalendar({ month: 'long', year: 'numeric' });

/** „5 luni”, „1 an și 2 luni”. Nimic în prima lună, când „din decembrie” spune destul. */
export function vechime(din: string, azi: string): string | undefined {
  const [a1, l1, z1] = din.split('-').map(Number);
  const [a2, l2, z2] = azi.split('-').map(Number);
  const total = (a2 - a1) * 12 + l2 - l1 - (z2 < z1 ? 1 : 0);
  if (total < 1) return undefined;
  const ani = Math.floor(total / 12);
  const luni = total % 12;
  return [ani && (ani === 1 ? '1 an' : `${ani} ani`), luni && (luni === 1 ? '1 lună' : `${luni} luni`)].filter(Boolean).join(' și ');
}
