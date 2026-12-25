import { allBrands } from "./brands.ts";
import { deliveries } from "./garmin.ts";
import { handler } from "./handler.ts";
import { receiver } from "./push.ts";
import { sealer } from "./seal.ts";

const same = (got: unknown, wanted: unknown) => {
  if (JSON.stringify(got) !== JSON.stringify(wanted)) throw new Error(`${JSON.stringify(got)} în loc de ${JSON.stringify(wanted)}`);
};
const at = (time: string) => Date.parse(time) / 1000;
const none = (error: unknown) => { throw error; };

// Câmpurile din documentația Garmin, cu valori inventate. Ceasul e pe ora Chișinăului.
const START = at("2026-03-02T22:00:00Z"), userId = "om-1", calendarDate = "2026-03-03", startTimeOffsetInSeconds = 7200;
const daily = {
  userId, calendarDate, startTimeInSeconds: START, startTimeOffsetInSeconds, steps: 11250, activeKilocalories: 1020.4,
  moderateIntensityDurationInSeconds: 1800, vigorousIntensityDurationInSeconds: 1200, averageStressLevel: 41,
  minHeartRateInBeatsPerMinute: 46, maxHeartRateInBeatsPerMinute: 171, restingHeartRateInBeatsPerMinute: 51,
  timeOffsetHeartRateSamples: { "15": 60, "30": 62, "660": 80, "90000": 99 },
};
const night = {
  userId, calendarDate, startTimeInSeconds: at("2026-03-02T21:20:00Z"), startTimeOffsetInSeconds, durationInSeconds: 24000,
  deepSleepDurationInSeconds: 6000, lightSleepDurationInSeconds: 12000, remSleepInSeconds: 6000, awakeDurationInSeconds: 600, unmeasurableSleepInSeconds: 0,
  sleepLevelsMap: {
    light: [{ startTimeInSeconds: at("2026-03-02T21:20:00Z"), endTimeInSeconds: at("2026-03-02T22:10:00Z") }],
    deep: [{ startTimeInSeconds: at("2026-03-02T22:10:00Z"), endTimeInSeconds: at("2026-03-02T23:00:00Z") }],
  },
};
const RUN = at("2026-03-03T17:00:00Z");
const run = {
  userId, summaryId: "x-7", activityId: 7, activityType: "TRAIL_RUNNING", startTimeInSeconds: RUN, startTimeOffsetInSeconds, durationInSeconds: 180,
  distanceInMeters: 600.2, averageHeartRateInBeatsPerMinute: 148, averageRunCadenceInStepsPerMinute: 168.6, activeKilocalories: 40, totalElevationGainInMeters: 12,
};
const samples = [0, 30, 60, 90, 120, 150].map((s, i) => ({
  startTimeInSeconds: RUN + s, heartRate: 140 + i, totalDistanceInMeters: i * 100, stepsPerMinute: 168, latitudeInDegree: 47.01, longitudeInDegree: 28.86,
}));

Deno.test("ziua și noaptea: cifrele, pulsul pe zece minute, fazele numărate de la miezul nopții", () => {
  const found = deliveries({ dailies: [daily], sleeps: [night], hrv: [{ userId, calendarDate, lastNightAvg: 61 }], userMetrics: [{ userId, calendarDate, vo2Max: 48 }] }, none);
  const [day, ...others] = found.get(userId)!.days, { heart, ...rest } = day;
  same([others.length, heart!.length, heart!.slice(0, 3)], [0, 144, [62, 80, null]]);
  same(rest.stats, { steps: 11250, kcal: 1020, active: 50, stress: 41, low: 46, high: 171, vo2max: 48 });
  same([rest.day, rest.resting, rest.hrv], [calendarDate, 51, 61]);
  same(rest.sleep, { minutes: 400, deep: 25, light: 50, rem: 25, awake: 10, from: -40, to: 370, stages: [[-40, 10, "light"], [10, 60, "deep"]] });
});

Deno.test("ce lipsește nu devine zero, iar o valoare nemăsurată nu apare", () => {
  const { days } = deliveries({ dailies: [{ userId, calendarDate, averageStressLevel: -1, steps: 0 }], sleeps: [{ userId, calendarDate }] }, none).get(userId)!;
  same(days, [{ day: calendarDate, stats: { steps: 0 } }]);
});

Deno.test("antrenamentul cu ture și puls pe minute, fără loc; retrimis, rămâne unul", () => {
  const { workouts } = deliveries({
    activities: [run, { ...run, activityId: 8, isParent: true }],
    activityDetails: [{ userId, activityId: 7, summary: run, samples, laps: [{ startTimeInSeconds: RUN }, { startTimeInSeconds: RUN + 90 }] }],
  }, none).get(userId)!;
  same(workouts, [{
    id: "7", at: "2026-03-03T17:00:00.000Z", sport: 102, seconds: 180, meters: 600, bpm: 148, heart: [141, 143, 145],
    details: { kcal: 40, cadence: 169, up: 12, laps: [
      { seconds: 90, meters: 300, bpm: 141, max: 142, cadence: 168 }, { seconds: 90, meters: 200, bpm: 144, max: 145, cadence: 168 }] },
  }]);
  const sport = (activityType: string) => deliveries({ activities: [{ ...run, activityType }] }, none).get(userId)!.workouts[0].sport;
  same(["RUNNING", "INDOOR_CYCLING", "STAIR_CLIMBING", "MOTORCYCLING", "CEVA_NOU"].map(sport), [100, 200, 400, 0, 0]);
});

/** Ușa pentru Garmin, cu ce a ajuns în bază. */
function door(options: { secret?: string; broken?: boolean } = { secret: "taina" }) {
  const saved: unknown[][] = [], logs: string[] = [];
  const open = receiver({
    secret: options.secret, log: (line) => logs.push(line),
    push: (...args) => options.broken ? Promise.reject(new Error("database_500")) : Promise.resolve(saved.push(args)),
  });
  const send = async (body: unknown, given = "taina") =>
    (await open(new Request("https://functie.test", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) }), given)).status;
  return { send, saved, logs };
}

Deno.test("fără adresa secretă nu intră nimic; fiecare om primește numai datele lui", async () => {
  same([await door({}).send({ dailies: [daily] }), await door().send({ dailies: [daily] }, "altceva")], [404, 404]);
  const d = door();
  same(await d.send({ hrv: [{ userId, calendarDate, lastNightAvg: 61 }, { userId: "om-2", calendarDate, lastNightAvg: 44 }], deregistrations: [{ userId: "om-3" }] }), 200);
  same(d.saved, [
    [userId, "save", { days: [{ day: calendarDate, hrv: 61 }], workouts: [] }],
    ["om-2", "save", { days: [{ day: calendarDate, hrv: 44 }], workouts: [] }],
    ["om-3", "lost"],
  ]);
});

Deno.test("Garmin trimite din nou numai când baza nu a salvat; o bucată stricată nu le oprește pe celelalte", async () => {
  same(await door({ secret: "taina", broken: true }).send({ dailies: [daily] }), 503);
  const d = door();
  same([await d.send("nu e json"), await d.send({ hrv: [{ userId, calendarDate: "ieri", lastNightAvg: 61 }, { userId, calendarDate, lastNightAvg: 61 }] })], [200, 200]);
  same([d.saved.length, d.logs], [1, ["watch-garmin unreadable", "watch-garmin skip format:garmin_date"]]);
});

Deno.test("drumul Garmin: aplicația dată de el, id-ul omului, reînnoirea fără citire și oprirea trimiterii", async () => {
  const box = await sealer(btoa("k".repeat(32))), NOW = Date.parse("2026-03-04T08:00:00Z");
  const calls: [string, Record<string, unknown>][] = [], asked: string[] = [], posts: URLSearchParams[] = [];
  let verifier: unknown;
  const run = handler({
    brands: allBrands((name) => ({ GARMIN_CLIENT_ID: "aplicatia", GARMIN_CLIENT_SECRET: "parola" })[name]),
    now: () => NOW, sealer: () => Promise.resolve(box), log: none,
    request: ((input: string, init: RequestInit = {}) => {
      asked.push((init.method ?? "GET") + " " + input);
      if (input.endsWith("/oauth/token")) {
        posts.push(init.body as URLSearchParams);
        return Promise.resolve(Response.json({ access_token: "acces", refresh_token: "reimprospatare", expires_in: 86400 }));
      }
      return Promise.resolve(init.method === "DELETE" ? new Response(null, { status: 204 }) : Response.json({ userId }));
    }) as typeof fetch,
    async exchange(_session, action, data = {}) {
      calls.push([action, data as Record<string, unknown>]);
      if (action === "start") verifier = (data as { verifier: string }).verifier;
      if (action === "take") return { provider: "garmin", verifier, consent_at: "2026-03-04T07:59:00Z", consent_version: "v1" };
      const link = { provider: "garmin", client: { client_id: "aplicatia", token: "https://connectapi.garmin.com/di-oauth2-service/oauth/token" }, tokens: await box.seal({ access: "vechi", refresh: "veche", expires: 0 }) };
      return action === "claim" ? { ...link, lock: "lacat", days: ["2026-03-04"] } : action === "disconnect" ? link : { ok: true };
    },
  });
  const send = async (body: object) => (await run(new Request("https://functie.test", {
    method: "POST", headers: { origin: "https://runlift.md", "content-type": "application/json" }, body: JSON.stringify({ session: "00000000-0000-4000-8000-000000000001", ...body }),
  }))).json();
  const url = new URL((await send({ action: "start", consent: "v1", provider: "garmin" })).url);
  same([url.origin + url.pathname, url.searchParams.get("client_id"), url.searchParams.has("scope"), url.href.includes("parola")], ["https://connect.garmin.com/oauth2Confirm", "aplicatia", false, false]);
  same(await send({ action: "finish", code: "cod", state: "stare" }), { linked: true });
  const link = calls.find(([name]) => name === "link")![1];
  same([link.person, posts[0].get("client_secret"), JSON.stringify(calls).includes("parola")], [userId, "parola", false]);
  calls.length = asked.length = 0;
  same(await send({ action: "sync" }), { left: 0 });
  same(calls.map(([name]) => name), ["claim", "tokens", "release"]);
  same(await send({ action: "disconnect" }), { disconnected: true });
  same(asked.at(-1), "DELETE https://apis.garmin.com/wellness-api/rest/user/registration");
  same(allBrands(() => undefined).has("garmin"), false);
});
