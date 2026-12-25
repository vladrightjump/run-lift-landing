import type { AntrenamentCeas, DateCeas, ZiCeas } from '../../../src/features/sanatate/data/api';

export const ziCeas = (day: string, rest: Partial<ZiCeas> = {}): ZiCeas => ({ day, sleep: null, resting: null, hrv: null, heart: null, stats: null, ...rest });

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
    // Marți și joi Run + Lift, sâmbătă și duminică alergare, vineri sală.
    const antrenat = w !== 1 && w !== 3, start = w === 6 || w === 0 ? 570 : 1140, durata = 55 + Math.round(r() * 12);
    const alearga = w === 6 || w === 0, sala = w === 5;
    const inimaAntr = Array.from({ length: durata }, (_, m) => Math.round(110 + Math.min(m, 10) * 3.5 + 18 * Math.sin(m / 3 + i)));
    const heart = Array.from({ length: 144 }, (_, s) => {
      if (i === 89 && s > 98) return null;
      const m = s * 10;
      if (antrenat && m >= start && m < start + durata) return inimaAntr[m - start];
      return Math.round(resting + (m < to ? 4 : 20 + 8 * Math.sin(s / 6)) + r() * 6);
    });
    const load42 = 58 + Math.round(i / 6), load7 = Math.round(load42 * (1.05 + 0.32 * Math.sin(i / 9)));
    const stats = {
      steps: 6200 + Math.round(r() * 5200) + (alearga ? 7000 : 0), kcal: 380 + Math.round(r() * 200) + (antrenat ? 480 : 0), active: 40 + (antrenat ? durata : 0),
      stress: 38 + Math.round(r() * 24), low: resting - 3, high: antrenat ? 172 : 121, load7, load42, recovery: Math.round(85 + r() * 26),
      ...(alearga && { vo2max: 47 + Math.round(i / 22), level: 70 + Math.round(i) / 10, pace: 296 - Math.round(i / 6), threshold: 166 + Math.round(i / 45) }),
    };
    days.push({ day, resting, stats, hrv: 60 + Math.round(r() * 14), heart, sleep: { minutes, deep: 22, light: 53, rem: 25, awake: 12, from, to, stages } });
    if (antrenat && i < 89) workouts.push({
      id: String(i), day, start, sport: alearga ? 100 : sala ? 402 : 1200, seconds: durata * 60 + 24, meters: sala ? null : (alearga ? 10400 : 5200) + Math.round(r() * 1600),
      bpm: Math.round(inimaAntr.reduce((a, b) => a + b) / durata), heart: inimaAntr, group: !alearga && !sala,
      details: {
        total: durata * 60 + 190, kcal: 520 + Math.round(r() * 160) + (alearga ? 240 : 0), load: 90 + Math.round(r() * 50), aerobic: 3.2, anaerobic: 1.8, focus: alearga ? 'Threshold' : 'Tempo',
        ...(!sala && { cadence: 168, stride: 108, power: 262, up: 64, down: 61, adjusted: 318, best: 281 }),
        ...(!sala && { laps: Array.from({ length: 6 }, (_, k) => alearga
          ? { seconds: 318 - k * 4, meters: 1000, bpm: 141 + k * 4, max: 150 + k * 4, power: 250 + k * 5, cadence: 166 + k }
          : k % 2 ? { name: 'Functional Workout', seconds: 260, bpm: 158, max: 171 } : { name: `Run ${k / 2 + 1}`, seconds: 300, meters: 1000, bpm: 149, max: 162, power: 255, cadence: 169 }) }),
      },
    });
  }
  return { access: true, brands: ['coros'], link: { provider: 'coros', synced_at: `${azi}T13:20:00Z`, lost: false, left: 0, agreed: true, fitness: { vo2max: 51, level: 78.9, pace: 281, resting: 54, k5: 1335, k10: 2790, k21: 6180, k42: 13020 } }, days, workouts, ...rest };
}
