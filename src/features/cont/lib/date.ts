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

const aziFmt = new Intl.DateTimeFormat('en-CA', { timeZone: FUS });
export const aziLaChisinau = (acum = Date.now()) => aziFmt.format(acum);
