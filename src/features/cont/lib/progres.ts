import type { ResultRow } from '../../../shared/lib/member';

/**
 * Cifrele panoului, calculate din antrenamentele ținute. Aceleași reguli ca `/eu` din bot
 * (`bot/src/lib/stats.ts`): „a venit" înseamnă „Vin" la un antrenament care a avut loc.
 */
type Zi = { date: string; came: boolean };

/** Lunea săptămânii, `YYYY-MM-DD`. Datele sunt zile de calendar, citite ca UTC. */
const luni = (iso: string): string => {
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

const INSIGNE = [
  { nume: 'Primul antrenament', cifra: '1', prag: 1, din: 'total' },
  { nume: '10 antrenamente', cifra: '10', prag: 10, din: 'total' },
  { nume: '25 de antrenamente', cifra: '25', prag: 25, din: 'total' },
  { nume: '50 de antrenamente', cifra: '50', prag: 50, din: 'total' },
  { nume: '4 săptămâni la rând', cifra: '4', prag: 4, din: 'serieMaxima' },
  { nume: '12 săptămâni la rând', cifra: '12', prag: 12, din: 'serieMaxima' },
] as const;

export const insigne = (p: Progres) =>
  INSIGNE.map((i) => ({ ...i, facut: Math.min(p[i.din], i.prag), obtinuta: p[i.din] >= i.prag }));

export const PROBE: Record<string, string> = {
  hyrox: 'HYROX, cursa completă',
  run_1k: 'Alergare 1 km',
  run_5k: 'Alergare 5 km',
  run_10k: 'Alergare 10 km',
  ski_1000: 'SkiErg 1000 m',
  sled_push: 'Sled Push 50 m',
  sled_pull: 'Sled Pull 50 m',
  burpee_broad_jump: 'Burpee Broad Jump 80 m',
  row_1000: 'Vâslit 1000 m',
  farmers_carry: 'Farmers Carry 200 m',
  sandbag_lunges: 'Sandbag Lunges 100 m',
  wall_balls: 'Wall Balls 100 de repetări',
};

/** Recordul fiecărei probe și cât s-a câștigat față de recordul dinaintea lui. */
export function recorduri(rezultate: ResultRow[]) {
  return Object.keys(PROBE).flatMap((kind) => {
    const ale = rezultate.filter((r) => r.kind === kind).sort((a, b) => a.done_on.localeCompare(b.done_on));
    if (!ale.length) return [];
    let record = ale[0];
    let castig: number | null = null;
    for (const r of ale.slice(1)) if (r.seconds < record.seconds) { castig = record.seconds - r.seconds; record = r; }
    return [{ kind, nume: PROBE[kind], record, castig, toate: [...ale].reverse() }];
  });
}

/** `mm:ss` sau `h:mm:ss`, în secunde. `null` când nu e un timp. */
export function citesteTimp(text: string): number | null {
  const m = /^(?:(\d{1,2}):)?(\d{1,2}):([0-5]\d)$/.exec(text.trim());
  if (!m || (m[1] !== undefined && Number(m[2]) > 59)) return null;
  const secunde = Number(m[1] ?? 0) * 3600 + Number(m[2]) * 60 + Number(m[3]);
  return secunde > 0 && secunde < 86_400 ? secunde : null;
}
export function scrieTimp(secunde: number): string {
  const doua = (n: number) => String(n).padStart(2, '0');
  const ore = Math.floor(secunde / 3600);
  const minute = Math.floor(secunde / 60) % 60;
  return ore ? `${ore}:${doua(minute)}:${doua(secunde % 60)}` : `${minute}:${doua(secunde % 60)}`;
}

/** „1 zi 11 h", „3 h 20 min", „12 min" până la start. */
export function panaLa(ms: number): string {
  const minute = Math.max(1, Math.ceil(ms / 60_000));
  const zile = Math.floor(minute / 1440);
  const ore = Math.floor(minute / 60) % 24;
  if (zile) return `${zile} ${zile === 1 ? 'zi' : 'zile'}${ore ? ` ${ore} h` : ''}`;
  return ore ? `${ore} h${minute % 60 ? ` ${minute % 60} min` : ''}` : `${minute} min`;
}
