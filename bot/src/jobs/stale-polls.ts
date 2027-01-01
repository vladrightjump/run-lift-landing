// Answers given on the website mark the poll in the group as stale; each tick
// redraws those polls, those that show another state, hour or place than their
// day has now, and those whose edit or reads failed (lib/poll-drawn.ts). The mark
// is cleared first, so an answer that lands during the redraw marks it again; a
// failed redraw puts the mark back. The same tick tells the group about a day
// changed in /admin while its poll had no saved id (jobs/day-ops.ts).
import { botFailure } from '../lib/log.js';
import { createAdminClient } from '../lib/supabase.js';
import { todayInTz } from '../lib/tz.js';
import { copiesToRestore, pollDue, redrawOwed, shownDay } from '../lib/poll-drawn.js';
import { realPorts, tellUnlistedDays } from './day-ops.js';
import { saveUnsavedPolls } from './send-poll.js';

export interface StalePollPorts {
  stale(): Promise<string[]>;
  mark(date: string, stale: boolean): Promise<void>;
  redraw(date: string): Promise<string | null>;
}

export async function redrawStalePolls(ports: StalePollPorts = stalePollPorts()): Promise<void> {
  for (const date of await ports.stale()) {
    await ports.mark(date, false);
    const started = performance.now();
    let error: unknown = null;
    let failed: boolean;
    try {
      failed = !!(await ports.redraw(date));
    } catch (e) {
      error = e;
      failed = true;
    }
    if (failed) {
      await ports.mark(date, true);
      botFailure('poll.redraw_stale', 'telegram', started, error, 'failed', { sessionDate: date });
    }
  }
}

const stalePollPorts = (): StalePollPorts => {
  const db = createAdminClient();
  return {
    async stale() {
      await saveUnsavedPolls();
      await tellUnlistedDays();
      const { data, error } = await db.from('training_sessions')
        .select('session_date, status, starts_at, location, poll_message_id, poll_stale')
        .gte('session_date', todayInTz());
      // Before the migration the column doesn't exist: nothing can be stale.
      if (error?.code === '42703') return [];
      if (error) throw error;
      return (data ?? [])
        .filter((row) => {
          const saved = row.poll_message_id as number | null;
          const due = !!saved && pollDue(saved, shownDay(row), !!row.poll_stale || redrawOwed(row.session_date as string));
          return due || (row.status !== 'cancelled' && copiesToRestore(row.session_date as string, saved).length > 0);
        })
        .map((row) => row.session_date as string);
    },
    async mark(date, stale) {
      const { error } = await db.from('training_sessions').update({ poll_stale: stale }).eq('session_date', date);
      if (error) throw error;
    },
    redraw: (date) => realPorts().redrawPoll(date),
  };
};
