import assert from "node:assert/strict";
import { test } from "node:test";
import { lastPollSentAt, pollSlots, silenceAlertDue } from "../src/lib/silence-alert.js";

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
