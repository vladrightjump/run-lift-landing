import * as fixtures from "./fixtures.ts";
import { addStages, FormatError, parseHeart, parseHrv, parseResting, parseSleep, parseWorkouts, tenMinutes } from "./parse.ts";

const same = (got: unknown, wanted: unknown) => {
  if (JSON.stringify(got) !== JSON.stringify(wanted)) {
    throw new Error(`${JSON.stringify(got)} în loc de ${JSON.stringify(wanted)}`);
  }
};

Deno.test("antrenamentele: durata cu și fără ore, distanța lipsă, fără loc și coordonate", () => {
  same(parseWorkouts(fixtures.workouts), [
    { id: "900000000000000002", start: 1772557200, end: 1772560920, sport: 1200, seconds: 3630, meters: 5250, bpm: 148 },
    { id: "900000000000000001", start: 1772433000, end: 1772434800, sport: 400, seconds: 1800, meters: null, bpm: 120 },
  ]);
  same(parseWorkouts("Sport Records — 2026-03-02 to 2026-03-03 (0 records)"), []);
  same(parseWorkouts(fixtures.workouts.replace("5.25 km", "432 m"))[0].meters, 432);
});

Deno.test("nopțile se numără de la miezul nopții zilei de trezire, iar fazele rămân în somnul principal", () => {
  const nights = parseSleep(fixtures.sleep);
  same([...nights.keys()], ["2026-03-03"]);
  addStages(fixtures.stages, nights);
  same(nights.get("2026-03-03"), {
    minutes: 430, deep: 22, light: 53, rem: 25, awake: 10, from: -40, to: 400,
    stages: [[-40, 10, "light"], [10, 60, "deep"], [60, 90, "rem"]],
  });
});

Deno.test("HRV ia valoarea zilei, nu punctele brute; pulsul în repaus lipsă rămâne lipsă", () => {
  same([...parseHrv(fixtures.hrv)], [["2026-03-03", 61]]);
  same([...parseHrv("Sleep HRV — x\nNo data found in the last 7 days.\n\nSleep HRV Time Series — Last 7 days\n2026-03-03: 44 ms")], []);
  same([...parseResting(fixtures.resting)], [["2026-03-03", 51]]);
});

Deno.test("pulsul zilei: goluri, mai multe valori într-un minut, medii pe zece minute", () => {
  const minutes = parseHeart(fixtures.heart("2026-03-03"));
  same([minutes[0], minutes[185], minutes[19 * 60]], [60, null, 150]);
  const slots = tenMinutes(minutes);
  same([slots.length, slots[0], slots[18], slots[114]], [144, 60, null, 150]);
});

Deno.test("un text necunoscut oprește citirea în loc să pară o zi goală", () => {
  const parsers = [parseWorkouts, parseSleep, parseHrv, parseResting, parseHeart];
  for (const parse of [...parsers, () => parseWorkouts("Sport Records (3 records)\n1. Altceva")]) {
    let error: unknown;
    try { parse("<html>mentenanță</html>"); } catch (caught) { error = caught; }
    if (!(error instanceof FormatError)) throw new Error("trebuia refuzat");
  }
});
