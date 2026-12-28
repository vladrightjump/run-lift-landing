import { http, HttpResponse, passthrough, delay, type HttpResponseResolver } from 'msw';
import { SUPABASE } from '../../src/shared/lib/backend';
import { editie } from './builders/edition';
import { dateSala } from './builders/sala';
import { trialData } from './builders/trial';
import { reel } from './builders/reels';
import { workout } from './builders/workouts';
import { publicStats, publicHomepage, publicTrialConfig } from './builders/public';
import { dateGiveaway } from './builders/giveaway';
import { dateFeedback } from './builders/feedback';

/** Override a named RPC without changing the shared endpoint matching. */
export const rpcHandler = (name: string, resolver: HttpResponseResolver) =>
  http.all(`${SUPABASE.url}/rest/v1/rpc/${name}`, resolver);

export const functionHandler = (name: string, resolver: HttpResponseResolver) =>
  http.post(`${SUPABASE.url}/functions/v1/${name}`, resolver);

/** One-shot transport override for HTTP errors and malformed response tests. */
export const responseHandler = (response: Response) =>
  http.all(`${SUPABASE.url}/*`, () => response, { once: true });

/** Rulările copiei de siguranță, citite de admin direct din GitHub. */
export const copieHandler = (rulari: object[]) =>
  http.get('https://api.github.com/repos/vladrightjump/run-lift-landing/actions/workflows/copie-baza.yml/runs', () => HttpResponse.json({ workflow_runs: rulari }));
export const rulareCopie = (la: number | string, conclusion: string | null = 'success', id = 1) =>
  ({ id, status: conclusion ? 'completed' : 'in_progress', conclusion, run_started_at: new Date(la).toISOString() });

export function createHandlers(overrides: Record<string, unknown> = {}, latencyMs = 0) {
  const defaults: Record<string, unknown> = {
    confirm_signup: 'confirmat',
    public_config: null,
    public_stats: publicStats(),
    public_homepage: publicHomepage(),
    public_group_home_settings: { revision: 0, settings: {} },
    public_achievement_settings: { revision: 0, settings: null },
    public_trial_config: publicTrialConfig(),
    public_training_reels: [],
    public_weekly_workouts: [],
    public_giveaway: null,
    member_watch: { access: false, brands: [], link: null, days: [], workouts: [] },
    admin_accounts: [],
    admin_check_token: true,
    admin_login: 'token-test',
    admin_logout: null,
    admin_list_registrations: [],
    admin_list_waitlist: [],
    admin_list_email_log: [],
    admin_list_events: [],
    admin_list_editions: [editie()],
    admin_list_launch_notifications: [],
    admin_list_email_templates: [],
    admin_get_event_config: [],
    admin_read_online_program: { revision: 0, draft: null, published: null },
    admin_list_training_reels: [reel()],
    admin_list_weekly_workout: [workout()],
    admin_sala_date: dateSala(),
    admin_sala_birthdays_status: [],
    admin_sala_donations: {
      month: '2027-01-01', firstSchedule: '2027-01-06', today: '2027-01-05', revision: 1, newCount: 0, message: 'Mulțumim!',
      members: [{ id: '1234', name: 'Maria Ionescu', dm: false, date: null, excluded: false, delivery: null, due: null }],
    },
    admin_sala_feedback_dashboard: dateFeedback(),
    admin_sala_feedback_profile: null,
    admin_sala_voturi: { posted_at: null, votes: [] },
    admin_sala_rezumat: null,
    admin_trial_data: trialData(),
    admin_goals: [],
    admin_messages: [],
    admin_training_feedback: [],
    admin_oameni: { inscrieri: [], zile_grup: [], cu_urari: [] },
    admin_training_asks: { auto: false, everyone: true, picked: [], bot_on: true, people: [], trainings: [] },
    admin_noutati: [],
    admin_giveaway_date: dateGiveaway({ giveaway: null }),
    ...overrides,
  };
  return [
    http.post(SUPABASE.url + '/auth/v1/otp', () => HttpResponse.json({})),
    ...Object.entries(defaults).map(([name, body]) => rpcHandler(name,
      async ({ request }) => {
        if (latencyMs) await delay(latencyMs);
        const response = typeof body === 'function' ? body(await request.json()) : body;
        return new HttpResponse(JSON.stringify(response), { headers: { 'Content-Type': 'application/json' } });
      }
    )),
    ...['registrations', 'event_waitlist', 'launch_notifications'].map((table) =>
      http.post(`${SUPABASE.url}/rest/v1/${table}`, () => new HttpResponse(null, { status: 201 }))
    ),
    http.get('https://api.github.com/*', () => HttpResponse.json({ workflow_runs: [rulareCopie(Date.now() - 3_600_000)] })),
    functionHandler('submit-form', () => HttpResponse.json({ ok: true })),
    functionHandler('send-email', () => HttpResponse.json({ sent: 1 })),
  ];
}
export const handlers = createHandlers();

/** Documents, fonts and Vite assets remain real; missing Supabase mocks fail. */
export const browserAssets = http.all(
  ({ request }) => new URL(request.url).origin !== new URL(SUPABASE.url).origin,
  () => passthrough()
);

/** JSON response and submitted bodies, shared by function transport characterizations. */
export const functionResponse = (name: string, body: unknown, status = 200) => {
  const requests: Record<string, unknown>[] = [];
  const handler = functionHandler(name, async ({ request }) => {
    requests.push(await request.json() as Record<string, unknown>);
    return HttpResponse.json(body as object, { status });
  });
  return { handler, requests };
};
