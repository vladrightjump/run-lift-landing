import assert from "node:assert/strict";
import { test } from "node:test";
import { createSilenceCheck, lastPollSentAt, pollSlots, silenceAlertDue } from "../src/lib/silence-alert.js";

// Monday 21 December 2026; Chișinău is UTC+2 in winter.
const at = (hhmm: string, day = "2026-12-21") => Date.parse(`${day}T${hhmm}:00+02:00`);
const MON_WED = [1, 3];
const sent = (sessionDate: string) => ({ session_date: sessionDate, poll_message_id: 77 });

// The send time as the tick finds it: from poll_time and the poll on the targeted training.
function pollAt(now: number, pollTime: string, rows = [sent("2026-12-22")]) {
  return lastPollSentAt(pollSlots(now, MON_WED, pollTime), rows);
}

test("silence for 3 hours after the 11:40 poll alerts", () => {
  const now = at("14:41");
  const poll = pollAt(now, "11:40");
  assert.equal(poll, at("11:40"));
  assert.equal(silenceAlertDue({ now, startedAt: at("08:00"), lastUpdateAt: at("10:00"), pollSentAt: poll, alertedPoll: null }), true);
});

test("the same poll does not alert a second time", () => {
  const now = at("15:00");
  const poll = pollAt(now, "11:40");
  assert.equal(silenceAlertDue({ now, startedAt: at("08:00"), lastUpdateAt: null, pollSentAt: poll, alertedPoll: at("11:40") }), false);
});

test("an update after the poll means no alert", () => {
  const now = at("14:41");
  assert.equal(silenceAlertDue({ now, startedAt: at("08:00"), lastUpdateAt: at("12:30"), pollSentAt: pollAt(now, "11:40"), alertedPoll: null }), false);
});

test("without a sent poll there is no alert, however long the silence", () => {
  const now = at("23:59");
  const poll = pollAt(now, "11:40", [{ session_date: "2026-12-22", poll_message_id: null }]);
  assert.equal(poll, null);
  assert.equal(silenceAlertDue({ now, startedAt: at("00:00", "2026-12-19"), lastUpdateAt: null, pollSentAt: poll, alertedPoll: null }), false);
});

test("the default 20:00 poll alerts at 23:01 without updates", () => {
  const now = at("23:01");
  const poll = pollAt(now, "20:00");
  assert.equal(poll, at("20:00"));
  assert.equal(silenceAlertDue({ now, startedAt: at("08:00"), lastUpdateAt: at("19:00"), pollSentAt: poll, alertedPoll: null }), true);
});

test("after a restart the poll time comes from the stored poll and the silence counts from the start", () => {
  const startedAt = at("13:00");
  const poll = pollAt(at("16:01"), "11:40");
  assert.equal(poll, at("11:40"));
  assert.equal(silenceAlertDue({ now: at("15:59"), startedAt, lastUpdateAt: null, pollSentAt: poll, alertedPoll: null }), false);
  assert.equal(silenceAlertDue({ now: at("16:01"), startedAt, lastUpdateAt: null, pollSentAt: poll, alertedPoll: null }), true);
});

test("a restart long after yesterday's poll does not alert for it", () => {
  const now = at("12:01", "2026-12-24");
  const poll = lastPollSentAt(pollSlots(now, MON_WED, "20:00"), [sent("2026-12-24")]);
  assert.equal(poll, at("20:00", "2026-12-23"));
  assert.equal(silenceAlertDue({ now, startedAt: at("09:00", "2026-12-24"), lastUpdateAt: null, pollSentAt: poll, alertedPoll: null }), false);
});

test("a new poll can alert again", () => {
  const now = at("14:41", "2026-12-23");
  const poll = lastPollSentAt(pollSlots(now, MON_WED, "11:40"), [sent("2026-12-22"), sent("2026-12-24")]);
  assert.equal(poll, at("11:40", "2026-12-23"));
  assert.equal(silenceAlertDue({ now, startedAt: at("08:00"), lastUpdateAt: at("12:00"), pollSentAt: poll, alertedPoll: at("11:40") }), true);
});

const ALERT = "⚠️ Botul n-a primit niciun mesaj de la Telegram în 3 ore de la sondaj. Verifică grupul și webhook-ul.";

// The check as index.ts runs it, with the clock, the session read and the admin alert replaced.
function harness() {
  const state = { lastUpdateAt: null as number | null, rows: [sent("2026-12-22")], reads: 0, alerts: [] as string[] };
  const readSessions = async (_dates: string[], _signal: AbortSignal) => {
    state.reads += 1;
    return state.rows;
  };
  const deps = {
    startedAt: at("08:00"),
    lastUpdateAt: () => state.lastUpdateAt,
    readSessions,
    alert: async (text: string) => { state.alerts.push(text); return true; },
  };
  const checkAt = (check: ReturnType<typeof createSilenceCheck>) => (now: number, pollDays = MON_WED) => check(now, pollDays, "11:40");
  return { state, deps, checkAt, check: checkAt(createSilenceCheck(deps)) };
}

test("the check alerts 3 hours after a poll, once for that poll and again for the next one", async () => {
  const { state, check } = harness();
  await check(at("14:39"));
  assert.deepEqual(state.alerts, []);
  await check(at("14:40"));
  await check(at("14:50"));
  assert.deepEqual(state.alerts, [ALERT]);
  state.rows = [sent("2026-12-24")];
  await check(at("14:40", "2026-12-23"));
  assert.deepEqual(state.alerts, [ALERT, ALERT]);
});

test("an update after the newest poll skips the session read", async () => {
  const { state, check } = harness();
  state.lastUpdateAt = at("12:00");
  await check(at("14:40"));
  assert.equal(state.reads, 0);
  assert.deepEqual(state.alerts, []);
});

test("without poll slots the check does nothing", async () => {
  const { state, check } = harness();
  await check(at("14:40"), []);
  assert.equal(state.reads, 0);
  assert.deepEqual(state.alerts, []);
});

test("a failed session read raises no alert and the next check can still alert", async () => {
  const { state, deps, checkAt } = harness();
  let failures = 1;
  const check = checkAt(createSilenceCheck({
    ...deps,
    readSessions: async (dates, signal) => {
      if (failures-- > 0) throw new Error("read failed");
      return deps.readSessions(dates, signal);
    },
  }));
  await assert.rejects(check(at("14:40")), /read failed/);
  assert.deepEqual(state.alerts, []);
  await check(at("14:50"));
  assert.deepEqual(state.alerts, [ALERT]);
});

test("an update that arrives during the session read stops the alert", async () => {
  const { state, deps, checkAt } = harness();
  const check = checkAt(createSilenceCheck({
    ...deps,
    readSessions: async (dates, signal) => {
      state.lastUpdateAt = at("14:40");
      return deps.readSessions(dates, signal);
    },
  }));
  await check(at("14:40"));
  assert.equal(state.reads, 1);
  assert.deepEqual(state.alerts, []);
});

test("the session read is given 10 seconds", async (t) => {
  const signal = new AbortController().signal;
  const timeout = t.mock.method(AbortSignal, "timeout", () => signal);
  const { deps, checkAt } = harness();
  const signals: AbortSignal[] = [];
  const check = checkAt(createSilenceCheck({
    ...deps,
    readSessions: async (dates, given) => {
      signals.push(given);
      return deps.readSessions(dates, given);
    },
  }));
  await check(at("14:40"));
  assert.deepEqual(timeout.mock.calls.map((call) => call.arguments), [[10_000]]);
  assert.equal(signals[0], signal);
});
