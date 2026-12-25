import { type Call, ToolError } from "./mcp.ts";
import { addStages, FormatError, parseHeart, parseHrv, parseResting, parseSleep, parseWorkouts, tenMinutes } from "./parse.ts";
import {
  type Details,
  type Fitness,
  parseDaily,
  parseEvoLab,
  parseFitness,
  parseLaps,
  parseRecovery,
  parseSummary,
  type Stats,
} from "./performance.ts";

const MS_DAY = 86400000;
const compact = (iso: string) => iso.replaceAll("-", "");
const shift = (iso: string, days: number) => new Date(Date.parse(iso) + days * MS_DAY).toISOString().slice(0, 10);

const clock = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Chisinau",
  hourCycle: "h23",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
});
/** Ziua și minutul de la Chișinău. */
function local(seconds: number) {
  const part = Object.fromEntries(clock.formatToParts(seconds * 1000).map(({ type, value }) => [type, value]));
  return { day: `${part.year}-${part.month}-${part.day}`, minute: Number(part.hour) * 60 + Number(part.minute) };
}

/** Cel mult patru cereri odată, ca să nu apăsăm pe serverul mărcii. */
async function inTurn<T, R>(items: T[], work: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(4, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await work(items[i]);
    }
  }));
  return results;
}

/**
 * Tot ce arată pagina pentru zilele cerute (în ordine, cel mult 14). O eroare la somn, puls sau
 * lista de antrenamente oprește salvarea. Datele de performanță pot lipsi la un ceas mai vechi sau
 * la un antrenament importat: acolo refuzul uneltei ajunge la `skip`, iar restul se salvează.
 * O cădere a serverului oprește și aici, altfel zilele ar rămâne citite cu goluri.
 */
export async function collect(call: Call, days: string[], skip: (error: unknown) => void) {
  async function optional<T>(ask: () => Promise<T>, otherwise: T): Promise<T> {
    try {
      return await ask();
    } catch (error) {
      if (!(error instanceof ToolError || error instanceof FormatError)) throw error;
      skip(error);
      return otherwise;
    }
  }
  const first = days[0], last = days[days.length - 1];
  const range = { startDate: compact(first), endDate: compact(last) };
  // Fazele și HRV vin pe cel mult șapte zile.
  const weeks = [];
  for (let from = first; from <= last; from = shift(from, 7)) {
    const to = shift(from, 6);
    weeks.push({ startDate: compact(from), endDate: compact(to < last ? to : last) });
  }

  const [workoutText, sleepText, dailyText, ...rest] = await inTurn([
    () => call("querySportRecords", { ...range, limit: 100 }),
    () => call("querySleepOverview", range),
    () => call("queryDailyHealthData", { ...range, metrics: "all" }),
    ...weeks.map((week) => () => call("querySleepHrv", week)),
    ...weeks.map((week) => () => call("querySleepStages", week)),
    ...days.map((day) => () => call("queryHeartRateTimeSeries", { startDate: compact(day) })),
  ], (ask) => ask());

  const nights = parseSleep(sleepText);
  const resting = parseResting(dailyText);
  const hrv = new Map(rest.slice(0, weeks.length).flatMap((text) => [...parseHrv(text)]));
  for (const text of rest.slice(weeks.length, 2 * weeks.length)) addStages(text, nights);
  const heart = new Map(days.map((day, i) => [day, parseHeart(rest[2 * weeks.length + i])]));

  const wanted = new Set(days);
  // Un antrenament din afara zilelor cerute vine cu ziua lui.
  const workouts = parseWorkouts(workoutText).map((workout) => ({ ...workout, on: local(workout.start) }))
    .filter(({ on }) => wanted.has(on.day));

  const none = new Map<string, Stats>();
  const history: Map<string, Stats>[] = [parseDaily(dailyText)];
  let fitness: Fitness | null = null;
  const details = new Map<string, Details>();
  await inTurn([
    async () => history.push(await optional(async () => parseEvoLab(await call("queryEvoLab", { ...range, section: "overview" })), none)),
    async () => history.push(await optional(async () => parseRecovery(await call("queryEvoLab", { ...range, section: "recovery" })), none)),
    async () => fitness = await optional(async () => parseFitness(await call("queryEvoLab", { section: "overview" }), dailyText), null),
    ...workouts.map(({ id, sport }) => () =>
      optional(async () => {
        const which = { labelId: id, sportType: sport };
        const summary = parseSummary(await call("queryActivitySummary", which));
        details.set(id, summary);
        details.set(id, { ...summary, laps: parseLaps(await call("queryActivityLapData", which)) });
      }, undefined)
    ),
  ], async (ask) => void await ask());

  return {
    fitness,
    days: days.map((day) => {
      const slots = tenMinutes(heart.get(day)!);
      const stats: Stats = Object.assign({}, ...history.map((source) => source.get(day)));
      return {
        day,
        sleep: nights.get(day) ?? null,
        resting: resting.get(day) ?? null,
        hrv: hrv.get(day) ?? null,
        heart: slots.some((v) => v !== null) ? slots : null,
        stats: Object.keys(stats).length ? stats : null,
      };
    }),
    workouts: workouts.map(({ start, end, on, ...workout }) => {
      const minutes = heart.get(on.day)!.slice(on.minute, on.minute + Math.max(1, Math.ceil((end - start) / 60)));
      return {
        ...workout,
        at: new Date(start * 1000).toISOString(),
        heart: minutes.some((v) => v !== null) ? minutes : null,
        details: details.get(workout.id) ?? null,
      };
    }),
  };
}
