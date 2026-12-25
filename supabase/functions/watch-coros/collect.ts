import type { Call } from "./mcp.ts";
import { addStages, parseHeart, parseHrv, parseResting, parseSleep, parseWorkouts, tenMinutes } from "./parse.ts";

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

/** Tot ce arată pagina pentru zilele cerute (în ordine, cel mult 14). Orice eroare oprește salvarea. */
export async function collect(call: Call, days: string[]) {
  const first = days[0], last = days[days.length - 1];
  const range = { startDate: compact(first), endDate: compact(last) };
  // Fazele și HRV vin pe cel mult șapte zile.
  const weeks = [];
  for (let from = first; from <= last; from = shift(from, 7)) {
    const to = shift(from, 6);
    weeks.push({ startDate: compact(from), endDate: compact(to < last ? to : last) });
  }

  const [workoutText, sleepText, restingText, ...rest] = await inTurn([
    () => call("querySportRecords", { ...range, limit: 100 }),
    () => call("querySleepOverview", range),
    () => call("queryDailyHealthData", { ...range, metrics: "heartRate" }),
    ...weeks.map((week) => () => call("querySleepHrv", week)),
    ...weeks.map((week) => () => call("querySleepStages", week)),
    ...days.map((day) => () => call("queryHeartRateTimeSeries", { startDate: compact(day) })),
  ], (ask) => ask());

  const nights = parseSleep(sleepText);
  const resting = parseResting(restingText);
  const hrv = new Map(rest.slice(0, weeks.length).flatMap((text) => [...parseHrv(text)]));
  for (const text of rest.slice(weeks.length, 2 * weeks.length)) addStages(text, nights);
  const heart = new Map(days.map((day, i) => [day, parseHeart(rest[2 * weeks.length + i])]));

  const wanted = new Set(days);
  return {
    days: days.map((day) => {
      const slots = tenMinutes(heart.get(day)!);
      return {
        day,
        sleep: nights.get(day) ?? null,
        resting: resting.get(day) ?? null,
        hrv: hrv.get(day) ?? null,
        heart: slots.some((v) => v !== null) ? slots : null,
      };
    }),
    workouts: parseWorkouts(workoutText).flatMap(({ start, end, ...workout }) => {
      const at = local(start);
      // Un antrenament din afara zilelor cerute vine cu ziua lui.
      if (!wanted.has(at.day)) return [];
      const minutes = heart.get(at.day)!.slice(at.minute, at.minute + Math.max(1, Math.ceil((end - start) / 60)));
      return [{
        ...workout,
        at: new Date(start * 1000).toISOString(),
        heart: minutes.some((v) => v !== null) ? minutes : null,
      }];
    }),
  };
}
