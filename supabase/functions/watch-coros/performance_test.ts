import * as fixtures from "./fixtures.ts";
import { FormatError } from "./parse.ts";
import { parseDaily, parseEvoLab, parseFitness, parseLaps, parseRecovery, parseSummary } from "./performance.ts";

const same = (got: unknown, wanted: unknown) => {
  if (JSON.stringify(got) !== JSON.stringify(wanted)) {
    throw new Error(`${JSON.stringify(got)} în loc de ${JSON.stringify(wanted)}`);
  }
};

Deno.test("ziua în cifre: miile cu virgulă, iar ce lipsește nu devine zero", () => {
  same([...parseDaily(fixtures.daily)], [
    ["2026-03-03", { steps: 11250, kcal: 1020, active: 61, stress: 41, low: 46, high: 171 }],
    ["2026-03-02", { steps: 4100, kcal: 310, active: 30, low: 47, high: 140 }],
  ]);
});

Deno.test("încărcarea și recuperarea vin pe zile, forma numai în zilele cu alergare", () => {
  same([...parseEvoLab(fixtures.evoLab)], [
    ["2026-03-03", { load7: 61, load42: 50, vo2max: 48, level: 71.5, pace: 305, threshold: 165 }],
    ["2026-03-02", { load7: 45, load42: 49 }],
  ]);
  same([...parseRecovery(fixtures.recovery)], [["2026-03-03", { recovery: 64 }], ["2026-03-02", { recovery: 100 }]]);
  same(parseFitness(fixtures.fitness, fixtures.daily), {
    vo2max: 48, level: 72, pace: 305, k5: 1450, k10: 3020, k21: 6720, k42: 14130, resting: 52,
  });
});

Deno.test("fișa antrenamentului: ritmul, efortul și caloriile", () => {
  same(parseSummary(fixtures.summary), {
    total: 3720, adjusted: 361, best: 312, cadence: 168, stride: 105, power: 250, up: 40, down: 38,
    kcal: 1010, load: 120, aerobic: 3.1, anaerobic: 1.4, focus: "Tempo",
  });
  same(parseSummary("🏋️ Gym Cardio Activity Details\n====\n\nCalories: 200 kcal"), { kcal: 200 });
});

Deno.test("turele: distanța în metri, pauzele marcate, fără totaluri și fără nume ciudate", () => {
  same(parseLaps(fixtures.laps), [
    { seconds: 350, meters: 1000, bpm: 140, max: 151, power: 240, cadence: 166 },
    { name: "Rest", rest: true, seconds: 60, bpm: 120 },
    { seconds: 45 },
  ]);
  same(parseLaps(JSON.stringify({ lapGroups: [{ type: 2, laps: [{ time: 1800, mode: 0 }] }] })), []);
});

Deno.test("un text necunoscut e refuzat", () => {
  for (const parse of [parseEvoLab, parseRecovery, (text: string) => parseFitness(text, ""), parseSummary, parseLaps]) {
    let error: unknown;
    try { parse("<html>mentenanță</html>"); } catch (caught) { error = caught; }
    if (!(error instanceof FormatError)) throw new Error("trebuia refuzat");
  }
});
