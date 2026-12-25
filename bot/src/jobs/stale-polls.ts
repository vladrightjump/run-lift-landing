// Answers given on the website mark the poll in the group as stale; each tick
// redraws those polls. The mark is cleared first, so an answer that lands
// during the redraw marks it again; a failed redraw puts the mark back.
import { botFailure } from '../lib/log.js';
import { createAdminClient } from '../lib/supabase.js';
import { todayInTz } from '../lib/tz.js';
import { realPorts } from './day-ops.js';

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
      const { data, error } = await db.from('training_sessions').select('session_date')
        .eq('poll_stale', true).not('poll_message_id', 'is', null).gte('session_date', todayInTz());
      // Before the migration the column doesn't exist: nothing can be stale.
      if (error?.code === '42703') return [];
      if (error) throw error;
      return (data ?? []).map((row) => row.session_date as string);
    },
    async mark(date, stale) {
      const { error } = await db.from('training_sessions').update({ poll_stale: stale }).eq('session_date', date);
      if (error) throw error;
    },
    redraw: (date) => realPorts().redrawPoll(date),
  };
};
