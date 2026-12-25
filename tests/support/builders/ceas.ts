import type { AntrenamentCeas, DateCeas, ZiCeas } from '../../../src/features/sanatate/data/api';

export const ziCeas = (day: string, rest: Partial<ZiCeas> = {}): ZiCeas => ({ day, sleep: null, resting: null, hrv: null, heart: null, ...rest });

/** 90 de zile inventate, aceleași la fiecare rulare: somn, puls și câte trei antrenamente pe săptămână. */
export function dateCeas(azi: string, rest: Partial<DateCeas> = {}): DateCeas {
  let samanta = 7;
  const r = () => { samanta = (samanta * 1103515245 + 12345) % 2147483648; return samanta / 2147483648 - 0.5; };
  const days: ZiCeas[] = [], workouts: AntrenamentCeas[] = [];
  for (let i = 0; i < 90; i++) {
    const d = new Date(Date.parse(azi) - (89 - i) * 86_400_000);
    const day = d.toISOString().slice(0, 10), w = d.getUTCDay();
    const from = -40 + Math.round(r() * 40), minutes = 430 + Math.round(r() * 90), to = from + minutes + 12;
    const stages: [number, number, 'light' | 'deep' | 'rem'][] = [];
    for (let t = from, k = 0; t < to; k++) {
      const faza = (['light', 'deep', 'light', 'rem'] as const)[k % 4], la = Math.min(to, t + 18 + (k * 7) % 20);
      stages.push([t, la, faza]);
      t = la;
    }
    const resting = 54 + Math.round(r() * 6);
    const antrenat = w === 2 || w === 4 || w === 6, start = w === 6 ? 570 : 1140, durata = 55 + Math.round(r() * 12);
    const inimaAntr = Array.from({ length: durata }, (_, m) => Math.round(110 + Math.min(m, 10) * 3.5 + 18 * Math.sin(m / 3 + i)));
    const heart = Array.from({ length: 144 }, (_, s) => {
      if (i === 89 && s > 98) return null;
      const m = s * 10;
      if (antrenat && m >= start && m < start + durata) return inimaAntr[m - start];
      return Math.round(resting + (m < to ? 4 : 20 + 8 * Math.sin(s / 6)) + r() * 6);
    });
    days.push({ day, resting, hrv: 60 + Math.round(r() * 14), heart, sleep: { minutes, deep: 22, light: 53, rem: 25, awake: 12, from, to, stages } });
    if (antrenat && i < 89) workouts.push({
      id: String(i), day, start, sport: w === 6 ? 100 : 1200, seconds: durata * 60, meters: 5200 + Math.round(r() * 1600),
      bpm: Math.round(inimaAntr.reduce((a, b) => a + b) / durata), heart: inimaAntr, group: w !== 6,
    });
  }
  return { access: true, link: { provider: 'coros', synced_at: `${azi}T13:20:00Z`, lost: false, left: 0 }, days, workouts, ...rest };
}
