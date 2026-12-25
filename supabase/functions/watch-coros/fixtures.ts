/** Răspunsuri inventate, în forma celor de la COROS. Niciun număr nu e al cuiva. */
export const workouts = `Sport Records — 2026-03-02 to 2026-03-03 (2 records)
========================

1. Hybrid Fitness — 2026-03-03
   Location: Parc
   Time Window: startTimestamp=1772557200 | endTimestamp=1772560920
   Duration: 1:00:30 | Distance: 5.25 km | Sets: 4
   Average Pace: 6:10 /km | Avg HR: 148 bpm | Calories: 500 kcal
   LabelId: 900000000000000002 | SportType: 1200

2. Gym Cardio — 2026-03-02
   Location: Gym Cardio
   Time Window: startTimestamp=1772433000 | endTimestamp=1772434800
   Duration: 30:00
 | Avg HR: 120 bpm | Calories: 200 kcal
   LabelId: 900000000000000001 | SportType: 400`;

export const sleep = `Sleep Overview
========================
Note: each record below is dated by its wake-up day.

2026-03-02
Sleep Score: 0
Sleep detail for this day is not available yet.

2026-03-03
Sleep Score: 88
Daily Sleep: 7h 20min (incl. naps)
Main Sleep (asleep): 7h 10min
Deep Sleep Ratio: 22%
Light Sleep Ratio: 53%
REM Ratio: 25%
Awake Time: 10 min
Main Sleep Window: 2026-03-02 23:20 - 2026-03-03 06:40
Naps Total: 10 min

Note: the requested window includes today (2026-03-04) but no sleep record for today was returned.`;

export const stages = `Sleep stages 2026-03-03 (UTC+02:00)
2026-03-02 23:20 - 2026-03-03 00:10 | light | 50 min
2026-03-03 00:10 - 2026-03-03 01:00 | deep | 50 min
01:00 - 01:30 rem 30 min
2026-03-03 14:00 - 2026-03-03 14:10 | light | 10 min

No sleep recorded for wake-up day 2026-03-02.`;

export const hrv = `Sleep HRV — 2026-03-02 to 2026-03-03
========================
Note: dates are wake-up days.

2026-03-03
Average HRV: 61 ms | Normal range: 52-70 ms

Sleep HRV Time Series — Last 2 days
========================

2026-03-02: no official sleep HRV value for this day; raw HRV points omitted.
2026-03-03: 00:10 44 ms, 00:20 47 ms`;

export const daily = `Daily Health Data — 20260302 to 20260303 | Resting HR (current): 52 bpm | HRV Baseline: 60 ms
Note: sleep entries are dated by their wake-up day.

--- 20260303 ---
Steps: 11,250 | Calories: 1,020 kcal | Exercise: 1h 1min
Average Stress: 41
Relaxed: No data
Heart Rate: Avg 71 bpm | Min 46 bpm | Max 171 bpm
Test RHR: 51 bpm

--- 20260302 ---
Steps: 4,100 | Calories: 310 kcal | Exercise: 30 min
Average Stress: No data
Heart Rate: Avg 70 bpm | Min 47 bpm | Max 140 bpm
Test RHR: No data`;

export const evoLab = `EvoLab — 2026-03-02 to 2026-03-03
2026-03-03: VO2max 48, running level 71.5, threshold pace 5:05 /km, threshold HR 165 bpm, load 6-week 50, load 7-day 61, ratio 1.22
2026-03-02: load 6-week 49, load 7-day 45, ratio 0.92`;

export const recovery = `Recovery — 2026-03-02 to 2026-03-03
2026-03-03: 64 %
2026-03-02: 100 %`;

export const fitness = `Fitness Assessment Overview
========================

VO2max: 48
Running Level: 72
Threshold Pace: 5:05 /km
5 km Prediction: 24:10
10 km Prediction: 50:20
Half Marathon Prediction: 1:52:00
Marathon Prediction: 3:55:30`;

export const summary = `🏃 Outdoor Run Activity Details
========================================

Workout Time: 1:00:30
Distance: 5.25 km
Total Time: 1:02:00
Average Pace: 6:10 /km
Moving Average Pace: 6:05 /km
Adjusted Pace: 6:01 /km
Best Kilometer: 5:12 /km
Average Heart Rate: 148 bpm
Average Cadence: 168 spm
Average Stride Length: 1.05 m
Average Power: 250 W
Elevation Gain / Loss: 40 m / 38 m
Calories: 1,010 kcal
Training Load: 120
Aerobic TE: 3.1
Anaerobic TE: 1.4
Training Focus: Tempo
Performance: Good`;

export const laps = JSON.stringify({
  source: "activityDetail",
  columns: [{ name: "distance", label: "Distance (cm)" }],
  lapGroups: [
    { type: 2, laps: [
      { lapIndex: 1, distance: 100000, time: 350.4, avgHr: 140, maxHr: 151, avgPower: 240, avgCadence: 166, mode: 0 },
      { lapProjectName: "Rest", time: 60.2, avgHr: 120, mode: 3 },
      { lapProjectName: "<b>x</b>", time: 45, avgHr: 0, mode: 14 },
      { lapIndex: 3, time: 105, mode: 16 },
    ] },
    { type: -1, laps: [{ lapIndex: 1, distance: 525000, time: 3630 }] },
  ],
});

/** Zi întreagă: 60 de bătăi, cu 150 în ora 19 și nimic noaptea între 3 și 4. */
export const heart = (day: string) =>
  `Heart rate ${day} (UTC+02:00), 1-minute samples, 1380 points; "-" = no sample\n` +
  Array.from({ length: 24 }, (_, hour) =>
    String(hour).padStart(2, "0") + ":00 " +
    Array(60).fill(hour === 3 ? "-" : hour === 19 ? "148/152+30" : "60").join(" ")).join("\n");
