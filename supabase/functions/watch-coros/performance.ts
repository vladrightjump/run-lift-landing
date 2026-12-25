import { byDay, duration, FormatError, number, within } from "./parse.ts";

/**
 * Datele de performanță: ziua în cifre, forma și ce s-a întâmplat într-un antrenament.
 * Un câmp pe care ceasul nu-l are lipsește din rezultat; pagina nu-l arată, în loc să arate zero.
 */
export type Stats = Partial<Record<
  "steps" | "kcal" | "active" | "stress" | "low" | "high" | "load7" | "load42" | "recovery" | "vo2max" | "level" | "pace" | "threshold",
  number
>>;
export type Fitness = Partial<Record<"vo2max" | "level" | "pace" | "resting" | "k5" | "k10" | "k21" | "k42", number>>;
export type Lap = { name?: string; rest?: true } & Partial<Record<"seconds" | "meters" | "bpm" | "max" | "power" | "cadence", number>>;
export type Details =
  & { focus?: string; laps?: Lap[] }
  & Partial<Record<
    "total" | "adjusted" | "best" | "cadence" | "stride" | "power" | "up" | "down" | "kcal" | "load" | "aerobic" | "anaerobic",
    number
  >>;

type Numbers = Record<string, number | null>;
/** Numai ce s-a găsit. */
export const known = <T>(values: Numbers) => Object.fromEntries(Object.entries(values).filter(([, value]) => value !== null)) as T;
/** Un număr scris cu virgulă la mii: 13,402. */
const whole = (text: string, pattern: RegExp, max: number) => {
  const found = text.match(pattern)?.[1];
  return found === undefined ? null : within(Number(found.replaceAll(",", "")), 0, max);
};
const decimal = (text: string, pattern: RegExp, max: number) => {
  const value = number(text, pattern);
  return value !== null && value >= 0 && value <= max ? value : null;
};
/** „4:23” și „1:36:35”, în secunde. */
const clock = (text: string, name: string) => {
  const found = text.match(new RegExp(name + ":?[ \\t]+((?:\\d+:)?\\d+:\\d{2})", "i"))?.[1];
  return found ? found.split(":").reduce((sum, part) => sum * 60 + Number(part), 0) : null;
};

const perDay = (text: string, read: (body: string) => Numbers) =>
  new Map([...byDay(text)].map(([date, body]) => [date, known<Stats>(read(body))]));

export const parseDaily = (text: string) =>
  perDay(text, (body) => ({
    steps: whole(body, /Steps:\s*([\d,]+)/i, 200000),
    kcal: whole(body, /Calories:\s*([\d,]+)/i, 20000),
    active: duration(body.match(/Exercise:\s*([^\n|]+)/i)?.[1]),
    stress: whole(body, /Average Stress:\s*(\d+)/i, 100),
    low: within(number(body, /Heart Rate:[^\n]*Min (\d+)/i), 20, 250),
    high: within(number(body, /Heart Rate:[^\n]*Max (\d+)/i), 20, 250),
  }));

export function parseEvoLab(text: string) {
  if (!/^\s*EvoLab|No [^\n]*data/i.test(text)) throw new FormatError("queryEvoLab");
  return perDay(text, (body) => ({
    load7: whole(body, /load 7-day (\d+)/i, 5000),
    load42: whole(body, /load 6-week (\d+)/i, 5000),
    vo2max: decimal(body, /VO2max ([\d.]+)/i, 100),
    level: decimal(body, /running level ([\d.]+)/i, 200),
    pace: clock(body, "threshold pace"),
    threshold: within(number(body, /threshold HR (\d+)/i), 60, 230),
  }));
}

export function parseRecovery(text: string) {
  if (!/^\s*Recovery|No [^\n]*data/i.test(text)) throw new FormatError("queryEvoLab");
  return perDay(text, (body) => ({ recovery: whole(body, /^[^\d\n]*(\d+)\s*%/, 100) }));
}

/** Forma de acum. Pulsul în repaus stă în titlul zilelor, nu pe o zi anume. */
export function parseFitness(text: string, daily: string): Fitness {
  if (!/^\s*Fitness Assessment|No [^\n]*data/i.test(text)) throw new FormatError("queryEvoLab");
  return known<Fitness>({
    vo2max: decimal(text, /VO2max:\s*([\d.]+)/i, 100),
    level: decimal(text, /Running Level:\s*([\d.]+)/i, 200),
    pace: clock(text, "Threshold Pace"),
    k5: clock(text, "\\b5 km Prediction"),
    k10: clock(text, "\\b10 km Prediction"),
    k21: clock(text, "Half Marathon Prediction"),
    k42: clock(text, "\\nMarathon Prediction"),
    resting: within(number(daily, /Resting HR \(current\):\s*(\d+)/i), 20, 250),
  });
}

export function parseSummary(text: string): Details {
  if (!/Activity Details/i.test(text)) throw new FormatError("queryActivitySummary");
  const focus = text.match(/Training Focus:\s*([A-Za-z0-9 ]{1,30})$/m)?.[1];
  const stride = decimal(text, /Average Stride Length:\s*([\d.]+)\s*m\b/i, 5);
  return {
    ...known<Details>({
      total: clock(text, "Total Time"),
      adjusted: clock(text, "Adjusted Pace"),
      best: clock(text, "Best Kilometer"),
      cadence: whole(text, /Average Cadence:\s*(\d+)/i, 400),
      stride: stride && Math.round(stride * 100),
      power: whole(text, /Average Power:\s*([\d,]+)/i, 3000),
      up: whole(text, /Elevation Gain[^:\n]*:\s*([\d,]+)/i, 20000),
      down: whole(text, /Elevation Gain \/ Loss:[^/\n]*\/\s*([\d,]+)/i, 20000),
      kcal: whole(text, /Calories:\s*([\d,]+)/i, 20000),
      load: whole(text, /Training Load:\s*([\d,]+)/i, 5000),
      aerobic: decimal(text, /^Aerobic TE:\s*([\d.]+)/im, 6),
      anaerobic: decimal(text, /^Anaerobic TE:\s*([\d.]+)/im, 6),
    }),
    ...(focus ? { focus } : {}),
  };
}

/** Tipurile de tură care nu sunt muncă: 3 și 15 sunt pauze, 16 și 17 repetă suma celorlalte. */
const RESTS = [3, 15], SUMS = [16, 17];
type RawLap = Record<string, unknown>;

/** Turele înregistrate de ceas. Una singură e chiar antrenamentul, deci nu spune nimic în plus. */
export function parseLaps(text: string): Lap[] {
  let groups: { type?: number; laps?: RawLap[] }[];
  try {
    groups = JSON.parse(text).lapGroups;
  } catch {
    throw new FormatError("queryActivityLapData");
  }
  if (!Array.isArray(groups)) throw new FormatError("queryActivityLapData");
  // Grupul -1 e totalul antrenamentului.
  const laps = (groups.find((group) => group.type !== -1 && group.laps?.length)?.laps ?? [])
    .filter((lap) => !SUMS.includes(Number(lap.mode)));
  if (laps.length < 2) return [];
  const read = (lap: RawLap, name: string, min: number, max: number) =>
    typeof lap[name] === "number" ? within(lap[name], min, max) : null;
  return laps.slice(0, 200).map((lap) => {
    const cm = read(lap, "distance", 1, 1e8), name = lap.lapProjectName;
    return {
      ...(typeof name === "string" && /^[\p{L}\d .()/&+'-]{1,40}$/u.test(name) ? { name } : {}),
      ...(RESTS.includes(Number(lap.mode)) ? { rest: true as const } : {}),
      ...known<Lap>({
        seconds: read(lap, "time", 0, 604800),
        meters: cm && Math.round(cm / 100),
        bpm: read(lap, "avgHr", 20, 250),
        max: read(lap, "maxHr", 20, 250),
        power: read(lap, "avgPower", 1, 3000),
        cadence: read(lap, "avgCadence", 1, 400),
      }),
    };
  });
}
