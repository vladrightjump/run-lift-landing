import { FormatError, type Sleep, type Stage, tenMinutes, within } from "./parse.ts";
import { type Details, known, type Lap, type Stats } from "./performance.ts";
import type { Brand } from "./brands.ts";
import { refresh, type Tokens } from "./oauth.ts";

/**
 * Garmin nu se citește: trimite el rezumatele, după fiecare sincronizare a ceasului, la adresa trecută
 * în portalul lui. Un pachet poate avea date de la mai mulți oameni, iar un rezumat retrimis îl înlocuiește pe cel vechi.
 *
 * Câmpurile vin din documentația publică, fără un cont de probă. Ce lipsește sau are altă formă lipsește și din rezultat.
 */
const API = "https://apis.garmin.com/wellness-api/rest/user/";

/** Id-ul omului la Garmin. Rămâne același și după o reconectare. */
async function person(request: typeof fetch, access: string): Promise<string> {
  const response = await request(API + "id", { signal: AbortSignal.timeout(15000), headers: { Authorization: "Bearer " + access } });
  const { userId } = response.ok ? await response.json() : {};
  if (typeof userId !== "string" || !userId || userId.length > 128) throw new Error("garmin_person");
  return userId;
}

/** Fără cererea asta Garmin ar trimite mai departe datele omului deconectat. */
async function unregister(request: typeof fetch, { access }: Tokens): Promise<boolean> {
  const response = await request(API + "registration", {
    method: "DELETE",
    signal: AbortSignal.timeout(8000),
    headers: { Authorization: "Bearer " + access },
  });
  await response.body?.cancel();
  return response.ok;
}

export const garmin = (client_id: string, client_secret: string): Brand => ({
  secret: { client_secret },
  app: (redirect_uri) => ({
    client_id,
    redirect_uri,
    authorize: "https://connect.garmin.com/oauth2Confirm",
    token: "https://connectapi.garmin.com/di-oauth2-service/oauth/token",
  }),
  person,
  // Accesul ține o zi, deci la deconectare e de obicei expirat.
  leave: async (request, client, tokens, now) =>
    unregister(request, tokens.expires > now + 60000 ? tokens : await refresh(request, client, { client_secret }, tokens, now)),
});

type Raw = Record<string, unknown>;
type Day = { day: string; sleep?: Sleep; resting?: number; hrv?: number; heart?: (number | null)[]; stats?: Stats };
type Workout = {
  id: string; at: string; sport: number; seconds: number; meters: number | null; bpm: number | null;
  heart: (number | null)[] | null; details: Details;
};
export type Delivery = { days: Day[]; workouts: Workout[]; lost: boolean };

const isRaw = (value: unknown): value is Raw => typeof value === "object" && value !== null && !Array.isArray(value);
const list = (value: unknown) => Array.isArray(value) ? value.filter(isRaw) : [];
const read = (from: Raw, name: string, min: number, max: number, scale = 1) => {
  const value = from[name];
  return typeof value === "number" ? within(value * scale, min, max) : null;
};
/** Un moment, în secunde. */
const moment = (from: Raw, name: string) => read(from, name, 1e9, 4e9);
const average = (values: number[]) => values.length ? Math.round(values.reduce((a, b) => a + b) / values.length) : null;

/** Codurile de sport sunt cele de la COROS, pe care le știe pagina. Ordinea contează: numele se termină în familia lui. */
const SPORTS: [RegExp, number][] = [
  [/^MOTOR/, 0], [/^(TREADMILL|INDOOR|VIRTUAL)_RUN/, 101], [/^(TRAIL|ULTRA)_RUN/, 102], [/^TRACK_RUN/, 103], [/RUN/, 100],
  [/HIK|MOUNTAINEER/, 104], [/CYCL|BIK|BMX/, 200], [/SWIM/, 300], [/STRENGTH/, 402], [/YOGA|PILATES/, 904], [/WALK/, 900],
  [/SKI|SNOWBOARD/, 500], [/ROWING/, 700], [/HIIT|CARDIO|FITNESS|ELLIPTICAL|STAIR|FLOOR_CLIMB/, 400], [/CLIMB|BOULDER/, 800],
  [/SOCCER|BASKETBALL|VOLLEYBALL|TENNIS|PADEL/, 1000],
];
const sportOf = (type: unknown) => typeof type === "string" ? SPORTS.find(([form]) => form.test(type))?.[1] ?? 0 : 0;

const dateOf = (summary: Raw) => {
  const date = summary.calendarDate;
  if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new FormatError("garmin_date");
  return date;
};

function daily(summary: Raw): Day {
  const slots = Array<number | null>(1440).fill(null), samples = summary.timeOffsetHeartRateSamples;
  // Un puls la 15 secunde, numărat de la începutul zilei. Cel mai nou din fiecare minut ajunge pentru media pe zece.
  if (isRaw(samples)) {
    for (const [offset, value] of Object.entries(samples)) {
      const bpm = typeof value === "number" ? within(value, 20, 250) : null, minute = Math.floor(Number(offset) / 60);
      if (bpm !== null && minute >= 0 && minute < 1440) slots[minute] = bpm;
    }
  }
  const heart = tenMinutes(slots), resting = read(summary, "restingHeartRateInBeatsPerMinute", 20, 250);
  const moderate = read(summary, "moderateIntensityDurationInSeconds", 0, 86400), vigorous = read(summary, "vigorousIntensityDurationInSeconds", 0, 86400);
  return {
    day: dateOf(summary),
    ...(resting ? { resting } : {}),
    ...(heart.some((v) => v !== null) ? { heart } : {}),
    stats: known<Stats>({
      steps: read(summary, "steps", 0, 200000),
      kcal: read(summary, "activeKilocalories", 0, 20000),
      active: moderate === null && vigorous === null ? null : Math.round(((moderate ?? 0) + (vigorous ?? 0)) / 60),
      // -1 înseamnă că nu au fost destule măsurători.
      stress: read(summary, "averageStressLevel", 1, 100),
      low: read(summary, "minHeartRateInBeatsPerMinute", 20, 250),
      high: read(summary, "maxHeartRateInBeatsPerMinute", 20, 250),
    }),
  };
}

const LEVELS: Stage[] = ["deep", "light", "rem", "awake"];
function night(summary: Raw): Day {
  const day = dateOf(summary), asleep = read(summary, "durationInSeconds", 1, 86400), start = moment(summary, "startTimeInSeconds");
  if (!asleep) return { day };
  const spent = (name: string) => read(summary, name, 0, 86400);
  const awake = spent("awakeDurationInSeconds"), unknown = spent("unmeasurableSleepInSeconds") ?? 0;
  const share = (name: string) => { const seconds = spent(name); return seconds === null ? null : within(seconds / asleep * 100, 0, 100); };
  // Minutele se numără de la miezul nopții zilei, la ora ceasului.
  const midnight = Date.parse(day + "T00:00:00Z") / 1000 - (read(summary, "startTimeOffsetInSeconds", -86400, 86400) ?? 0);
  const minute = (seconds: number) => Math.round((seconds - midnight) / 60);
  const levels = isRaw(summary.sleepLevelsMap) ? summary.sleepLevelsMap : {};
  const stages = LEVELS.flatMap((stage) => list(levels[stage]).flatMap((part): Sleep["stages"] => {
    const from = moment(part, "startTimeInSeconds"), to = moment(part, "endTimeInSeconds");
    return from && to && to > from ? [[minute(from), minute(to), stage]] : [];
  })).sort((a, b) => a[0] - b[0]);
  return {
    day,
    sleep: {
      minutes: Math.round(asleep / 60),
      deep: share("deepSleepDurationInSeconds"),
      light: share("lightSleepDurationInSeconds"),
      rem: share("remSleepInSeconds"),
      awake: awake === null ? null : Math.round(awake / 60),
      from: start && minute(start),
      // Durata nu cuprinde timpul treaz și pe cel nemăsurat.
      to: start && Math.max(minute(start + asleep + (awake ?? 0) + unknown), ...stages.map(([, to]) => to)),
      stages,
    },
  };
}

const variability = (summary: Raw): Day => {
  const hrv = read(summary, "lastNightAvg", 1, 400);
  return { day: dateOf(summary), ...(hrv ? { hrv } : {}) };
};
const metrics = (summary: Raw): Day => {
  const vo2max = summary.vo2Max;
  return { day: dateOf(summary), stats: typeof vo2max === "number" && vo2max > 0 && vo2max <= 100 ? { vo2max } : {} };
};

function activity(summary: Raw, id = summary.activityId): Workout | null {
  const start = moment(summary, "startTimeInSeconds"), seconds = read(summary, "durationInSeconds", 0, 604800);
  if (!/^\w{1,64}$/.test(String(id ?? "")) || !start || seconds === null) throw new FormatError("garmin_activity");
  // Un triatlon vine și întreg, și pe bucăți: rămân bucățile.
  if (summary.isParent === true) return null;
  return {
    id: String(id),
    at: new Date(start * 1000).toISOString(),
    sport: sportOf(summary.activityType),
    seconds,
    meters: read(summary, "distanceInMeters", 1, 1e7),
    bpm: read(summary, "averageHeartRateInBeatsPerMinute", 20, 250),
    heart: null,
    details: known<Details>({
      kcal: read(summary, "activeKilocalories", 0, 20000),
      cadence: read(summary, "averageRunCadenceInStepsPerMinute", 1, 400),
      up: read(summary, "totalElevationGainInMeters", 0, 20000),
      down: read(summary, "totalElevationLossInMeters", 0, 20000),
    }),
  };
}

/** O tură are la Garmin numai ora la care începe. Restul se socotește din măsurătorile ei. */
function lapsOf(raw: unknown, samples: Raw[], end: number): Lap[] {
  const starts = list(raw).map((lap) => moment(lap, "startTimeInSeconds")).filter((at) => at !== null).sort((a, b) => a - b);
  if (starts.length < 2) return [];
  const reach = (upTo: number) =>
    samples.reduce((far, s) => Number(s.startTimeInSeconds) <= upTo ? Math.max(far, read(s, "totalDistanceInMeters", 0, 1e7) ?? 0) : far, 0);
  return starts.slice(0, 200).map((from, i) => {
    const to = starts[i + 1] ?? end, inside = samples.filter((s) => Number(s.startTimeInSeconds) >= from && Number(s.startTimeInSeconds) < to);
    const all = (name: string, max: number) => inside.map((s) => read(s, name, 1, max)).filter((v) => v !== null);
    const bpm = all("heartRate", 250);
    return known<Lap>({
      seconds: Math.max(0, to - from),
      meters: reach(to) - reach(from) || null,
      bpm: average(bpm),
      max: bpm.length ? Math.max(...bpm) : null,
      power: average(all("powerInWatts", 3000)),
      cadence: average(all("stepsPerMinute", 400)),
    });
  });
}

/** Antrenamentul cu măsurătorile lui. Din ele rămân pulsul pe minute și turele; locul nu se citește. */
function detailed(entry: Raw): Workout | null {
  const summary = isRaw(entry.summary) ? entry.summary : {};
  const workout = activity(summary, entry.activityId ?? summary.activityId);
  if (!workout) return null;
  const start = Date.parse(workout.at) / 1000, samples = list(entry.samples);
  const minutes: number[][] = Array.from({ length: Math.min(1440, Math.max(1, Math.ceil(workout.seconds / 60))) }, () => []);
  for (const sample of samples) {
    const bpm = read(sample, "heartRate", 20, 250), at = moment(sample, "startTimeInSeconds");
    if (bpm && at) minutes[Math.floor((at - start) / 60)]?.push(bpm);
  }
  const heart = minutes.map(average), laps = lapsOf(entry.laps, samples, start + workout.seconds);
  return { ...workout, heart: heart.some((v) => v !== null) ? heart : null, details: { ...workout.details, ...(laps.length ? { laps } : {}) } };
}

/** Un pachet, împărțit pe oameni. O bucată neînțeleasă ajunge la `skip` și nu le oprește pe celelalte. */
export function deliveries(body: unknown, skip: (error: unknown) => void): Map<string, Delivery> {
  const people = new Map<string, { days: Map<string, Day>; workouts: Map<string, Workout>; lost: boolean }>();
  const each = (name: string, take: (entry: Raw, owner: { days: Map<string, Day>; workouts: Map<string, Workout>; lost: boolean }) => void) => {
    for (const entry of list(isRaw(body) ? body[name] : [])) {
      const { userId } = entry;
      if (typeof userId !== "string" || !userId || userId.length > 128) continue;
      const owner = people.get(userId) ?? { days: new Map(), workouts: new Map(), lost: false };
      try {
        take(entry, owner);
        people.set(userId, owner);
      } catch (error) {
        skip(error);
      }
    }
  };
  const days = (name: string, turn: (summary: Raw) => Day) =>
    each(name, (entry, { days }) => {
      const next = turn(entry), known = days.get(next.day);
      days.set(next.day, { ...known, ...next, ...(known?.stats || next.stats ? { stats: { ...known?.stats, ...next.stats } } : {}) });
    });
  const workouts = (name: string, turn: (summary: Raw) => Workout | null) =>
    each(name, (entry, { workouts }) => {
      const next = turn(entry);
      if (next) workouts.set(next.id, next);
    });
  days("dailies", daily);
  days("sleeps", night);
  days("hrv", variability);
  days("userMetrics", metrics);
  workouts("activities", (entry) => activity(entry));
  workouts("activityDetails", detailed);
  each("deregistrations", (_, owner) => { owner.lost = true; });
  return new Map([...people].map(([id, { days, workouts, lost }]) => [id, { days: [...days.values()], workouts: [...workouts.values()], lost }]));
}
