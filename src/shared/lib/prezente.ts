/**
 * Cifrele panoului, calculate din antrenamentele ținute. Aceleași reguli ca `/eu` din bot
 * (`bot/src/lib/stats.ts`): „a venit" înseamnă „Vin" la un antrenament care a avut loc.
 */
export type Zi = { date: string; came: boolean };

/** Lunea săptămânii, `YYYY-MM-DD`. Datele sunt zile de calendar, citite ca UTC. */
export const luni = (iso: string): string => {
  const d = new Date(iso + 'T00:00:00Z');
  return new Date(d.getTime() - ((d.getUTCDay() + 6) % 7) * 86_400_000).toISOString().slice(0, 10);
};

/**
 * Săptămâni la rând cu cel puțin un antrenament. O săptămână fără antrenamente nu rupe seria,
 * iar săptămâna curentă, încă neîncheiată, nu o rupe nici ea.
 */
function serii(zile: Zi[], azi: string): { curenta: number; maxima: number } {
  const saptamani = new Map<string, boolean>();
  for (const z of zile) saptamani.set(luni(z.date), (saptamani.get(luni(z.date)) ?? false) || z.came);
  let curenta = 0;
  let maxima = 0;
  for (const [saptamana, venit] of [...saptamani].sort(([a], [b]) => a.localeCompare(b))) {
    if (venit) curenta += 1;
    else if (saptamana !== luni(azi)) curenta = 0;
    maxima = Math.max(maxima, curenta);
  }
  return { curenta, maxima };
}

export function progres(zile: Zi[], azi: string) {
  const venite = zile.filter((z) => z.came);
  const { curenta, maxima } = serii(zile, azi);
  return { luna: venite.filter((z) => z.date.slice(0, 7) === azi.slice(0, 7)).length, total: venite.length, serie: curenta, serieMaxima: maxima };
}
export type Progres = ReturnType<typeof progres>;

/** Lunile cu antrenamente, cea mai nouă întâi. */
export function peLuni(zile: Zi[], cate: number): { luna: string; zile: Zi[]; venite: number }[] {
  const grupate = new Map<string, Zi[]>();
  for (const z of zile) grupate.set(z.date.slice(0, 7), [...(grupate.get(z.date.slice(0, 7)) ?? []), z]);
  return [...grupate].sort(([a], [b]) => b.localeCompare(a)).slice(0, cate)
    .map(([luna, z]) => ({ luna, zile: z, venite: z.filter((x) => x.came).length }));
}
