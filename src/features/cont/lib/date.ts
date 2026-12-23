import { FUS } from '../../../shared/lib/formatare';

/** Zilele de calendar vin ca `YYYY-MM-DD`; amiaza UTC le ține în aceeași zi oriunde. */
const zi = (iso: string) => new Date(iso + 'T12:00:00Z');
const forma = (optiuni: Intl.DateTimeFormatOptions) => {
  const f = new Intl.DateTimeFormat('ro-RO', { timeZone: 'UTC', ...optiuni });
  return (iso: string) => f.format(zi(iso)).replace('.', '');
};
export const ziuaSaptamanii = forma({ weekday: 'long' });
export const ziScurta = forma({ day: 'numeric', month: 'short' });
export const ziCuAn = forma({ day: 'numeric', month: 'short', year: 'numeric' });
export const lunaCuAn = forma({ month: 'long', year: 'numeric' });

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

const aziFmt = new Intl.DateTimeFormat('en-CA', { timeZone: FUS });
export const aziLaChisinau = (acum = Date.now()) => aziFmt.format(acum);
