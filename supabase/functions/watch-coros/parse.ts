/**
 * Uneltele COROS răspund cu text scris pentru oameni, nu cu JSON. Aici textul devine date.
 *
 * Un răspuns pe care nu-l recunoaștem aruncă `FormatError`: dacă marca schimbă forma textului,
 * datele păstrate rămân cum sunt, în loc să fie înlocuite cu nimic.
 */
export class FormatError extends Error {
  constructor(public tool: string) {
    super("format:" + tool);
  }
}

export type Stage = "deep" | "light" | "rem" | "awake";
/** Minutele se numără de la miezul nopții zilei în care te trezești; seara dinainte e negativă. */
export type Sleep = {
  minutes: number;
  deep: number | null;
  light: number | null;
  rem: number | null;
  awake: number | null;
  from: number | null;
  to: number | null;
  stages: [number, number, Stage][];
};
export type Workout = {
  id: string;
  start: number;
  end: number;
  sport: number;
  seconds: number;
  meters: number | null;
  bpm: number | null;
};

export const number = (text: string, pattern: RegExp) => {
  const found = text.match(pattern)?.[1];
  return found === undefined ? null : Number(found);
};
export const within = (value: number | null, min: number, max: number) =>
  value !== null && value >= min && value <= max ? Math.round(value) : null;
const day = (iso: string) => Date.parse(iso + "T00:00:00Z") / 60000;
const minuteOf = (time: string) =>
  Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

/** Bucata fiecărei zile. Data încheie titlul: singură, după câteva cuvinte, între liniuțe sau cu două puncte. */
export function byDay(text: string) {
  const days = new Map<string, string>();
  const heads = [
    ...text.matchAll(/^[A-Za-z \t-]{0,40}(\d{4})-?(\d{2})-?(\d{2})(?:[ \t]*-{2,})?(?=[ \t]*(?:$|[:(]))/gm),
  ];
  heads.forEach((head, i) => {
    const date = `${head[1]}-${head[2]}-${head[3]}`;
    const body = text.slice(head.index + head[0].length, heads[i + 1]?.index);
    days.set(date, (days.get(date) ?? "") + body);
  });
  return days;
}

export function parseWorkouts(text: string): Workout[] {
  if (!/^\s*Sport Records|No [^\n]*(?:records|activit|workout|data)/i.test(text)) {
    throw new FormatError("querySportRecords");
  }
  const found: Workout[] = [];
  for (const entry of text.split(/\n(?=\d+\. )/).slice(1)) {
    const id = entry.match(/LabelId:\s*(\w{1,64})/)?.[1];
    const start = number(entry, /startTimestamp=(\d+)/);
    const time = entry.match(/Duration:\s*((?:\d+:)?\d+:\d{2})/)?.[1];
    if (!id || !start || !time) continue;
    const seconds = time.split(":").reduce((sum, part) => sum * 60 + Number(part), 0);
    const distance = entry.match(/Distance:\s*([\d.]+)\s*(km|m)\b/);
    found.push({
      id,
      start,
      end: number(entry, /endTimestamp=(\d+)/) ?? start + seconds,
      sport: number(entry, /SportType:\s*(\d+)/) ?? 0,
      seconds,
      meters: distance ? Math.round(Number(distance[1]) * (distance[2] === "km" ? 1000 : 1)) : null,
      bpm: within(number(entry, /Avg HR:\s*(\d+)/), 20, 250),
    });
  }
  // Un titlu care anunță antrenamente pe care nu le-am înțeles nu înseamnă „niciunul”.
  if (!found.length && /\([1-9]\d* records?\)/.test(text)) throw new FormatError("querySportRecords");
  return found;
}

export const duration = (text: string | undefined) => {
  const part = text?.match(/^(?:(\d+)\s*h)?\s*(?:(\d+)\s*min)?/);
  return part && (part[1] || part[2]) ? Number(part[1] ?? 0) * 60 + Number(part[2] ?? 0) : null;
};

export function parseSleep(text: string): Map<string, Sleep> {
  if (!/^\s*Sleep Overview|No [^\n]*(?:sleep|data)/i.test(text)) throw new FormatError("querySleepOverview");
  const nights = new Map<string, Sleep>();
  for (const [date, body] of byDay(text)) {
    const minutes = duration(body.match(/Main Sleep \(asleep\):\s*([^\n]+)/i)?.[1]);
    if (!minutes) continue;
    const ratio = (name: string) => within(number(body, new RegExp(name + " Ratio:\\s*(\\d+)", "i")), 0, 100);
    const window = body.match(
      /Main Sleep Window:\s*(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2})\s*-\s*(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2})/i,
    );
    nights.set(date, {
      minutes,
      deep: ratio("Deep Sleep"),
      light: ratio("Light Sleep"),
      rem: ratio("REM"),
      awake: duration(body.match(/Awake Time:\s*([^\n]+)/i)?.[1]),
      from: window ? day(window[1]) - day(date) + minuteOf(window[2]) : null,
      to: window ? day(window[3]) - day(date) + minuteOf(window[4]) : null,
      stages: [],
    });
  }
  return nights;
}

/**
 * Fazele din somnul principal. Ghidul COROS nu arată un exemplu, deci citim orice rând cu două ore
 * și numele unei faze. Fără faze cadranul arată un singur arc, deci lipsa lor nu e o eroare.
 */
export function addStages(text: string, nights: Map<string, Sleep>) {
  for (const [date, body] of byDay(text)) {
    const night = nights.get(date);
    if (!night || night.from === null || night.to === null) continue;
    for (const line of body.split("\n")) {
      const stage = line.match(/\b(awake|light|deep|rem)\b/i)?.[1].toLowerCase() as Stage | undefined;
      const times = [...line.matchAll(/(?:(\d{4}-\d{2}-\d{2})[ T])?(\d{2}:\d{2})(?::\d{2})?/g)];
      if (!stage || times.length < 2) continue;
      const [from, to] = times.map(([, on, time]) =>
        on
          ? day(on) - day(date) + minuteOf(time)
          // Fără dată: orele de după prânz sunt din seara dinainte.
          : minuteOf(time) - (night.from! < 0 && minuteOf(time) >= 720 ? 1440 : 0)
      );
      if (to > from && from >= night.from && to <= night.to) night.stages.push([from, to, stage]);
    }
    night.stages.sort((a, b) => a[0] - b[0]);
  }
}

export function parseHrv(text: string): Map<string, number> {
  if (!/HRV/.test(text)) throw new FormatError("querySleepHrv");
  // După titlul seriei urmează punctele brute, care nu sunt valoarea zilei.
  const official = text.split(/Sleep HRV Time Series/i)[0];
  const values = new Map<string, number>();
  for (const [date, body] of byDay(official)) {
    const value = number(body, /(?:average|avg)[^\d\n]*(\d+)/i) ?? number(body, /(\d+)\s*ms/i);
    const hrv = within(value, 1, 400);
    if (hrv) values.set(date, hrv);
  }
  return values;
}

export function parseResting(text: string): Map<string, number> {
  if (!/^\s*Daily Health Data|No [^\n]*data/i.test(text)) throw new FormatError("queryDailyHealthData");
  const values = new Map<string, number>();
  for (const [date, body] of byDay(text)) {
    const resting = within(number(body, /(?:RHR|Resting Heart Rate)[^\d\n]*(\d+)/i), 20, 250);
    if (resting) values.set(date, resting);
  }
  return values;
}

/** Pulsul zilei, câte o valoare pe minut. Schimbarea fusului deschide un tabel nou în aceeași zi. */
export function parseHeart(text: string): (number | null)[] {
  if (!/^\s*Heart rate|No [^\n]*(?:heart|data|sample)/i.test(text)) throw new FormatError("queryHeartRateTimeSeries");
  const minutes: (number | null)[] = Array(1440).fill(null);
  for (const [, hour, row] of text.matchAll(/^(\d{2}):00[ \t]+(.+)$/gm)) {
    row.trim().split(/\s+/).slice(0, 60).forEach((slot, minute) => {
      const values = slot.split("/").map((v) => Number(v.split("+")[0])).filter((v) => v >= 20 && v <= 250);
      if (values.length && Number(hour) < 24) {
        minutes[Number(hour) * 60 + minute] = Math.round(values.reduce((a, b) => a + b) / values.length);
      }
    });
  }
  return minutes;
}

/** Media pe câte zece minute, cât arată cadranul. */
export const tenMinutes = (minutes: (number | null)[]) =>
  Array.from({ length: 144 }, (_, i) => {
    const values = minutes.slice(i * 10, i * 10 + 10).filter((v) => v !== null);
    return values.length ? Math.round(values.reduce((a, b) => a + b) / values.length) : null;
  });
