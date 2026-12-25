/**
 * Cifrele panoului, calculate din antrenamentele ținute. Aceleași reguli ca `/eu` din bot
 * (`bot/src/lib/stats.ts`): „a venit" înseamnă „Vin" la un antrenament care a avut loc.
 */
export type Zi = { date: string; came: boolean };

/** Lunea săptămânii, `YYYY-MM-DD`. Datele sunt zile de calendar, citite ca UTC. */
const luni = (iso: string): string => {
  const d = new Date(iso + 'T00:00:00Z');
  return new Date(d.getTime() - ((d.getUTCDay() + 6) % 7) * 86_400_000).toISOString().slice(0, 10);
};

/** Săptămânile cu antrenamente, în ordine, fiecare cu prima zi în care a venit, dacă a venit. */
export function saptamanile(zile: Zi[]): { luni: string; venit?: string }[] {
  const prima = new Map<string, string | undefined>();
  for (const z of zile) {
    const venit = prima.get(luni(z.date));
    prima.set(luni(z.date), z.came && (!venit || z.date < venit) ? z.date : venit);
  }
  return [...prima].sort(([a], [b]) => a.localeCompare(b)).map(([l, venit]) => ({ luni: l, venit }));
}

/**
 * Săptămâni la rând cu cel puțin un antrenament. O săptămână fără antrenamente nu rupe seria,
 * iar săptămâna curentă, încă neîncheiată, nu o rupe nici ea.
 */
const seria = (zile: Zi[], azi: string): number =>
  saptamanile(zile).reduce((lungime, s) => s.venit ? lungime + 1 : s.luni === luni(azi) ? lungime : 0, 0);

export function progres(zile: Zi[], azi: string) {
  const venite = zile.filter((z) => z.came);
  return { luna: venite.filter((z) => z.date.slice(0, 7) === azi.slice(0, 7)).length, total: venite.length, serie: seria(zile, azi) };
}
export type Progres = ReturnType<typeof progres>;

/** Lunile cu antrenamente, cea mai nouă întâi. */
export function peLuni(zile: Zi[], cate: number): { luna: string; zile: Zi[]; venite: number }[] {
  const grupate = new Map<string, Zi[]>();
  for (const z of zile) grupate.set(z.date.slice(0, 7), [...(grupate.get(z.date.slice(0, 7)) ?? []), z]);
  return [...grupate].sort(([a], [b]) => b.localeCompare(a)).slice(0, cate)
    .map(([luna, z]) => ({ luna, zile: z, venite: z.filter((x) => x.came).length }));
}
