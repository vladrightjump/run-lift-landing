import { googleMembers } from './memberAccess';
import { googleRequest, watchGoogleMember } from './googleMember';
import { AuthClient } from '@supabase/auth-js';
import { useEffect, useRef, useState } from 'react';
import { SUPABASE } from './backend';
import { getTurnstileToken, type Ecran } from './turnstile';

type MemberEvent = { edition: number; status: 'registered' | 'waiting' | 'withdrawn'; current?: boolean };
export type WorkoutResult = { done: boolean; effort: string; note: string };
type Entry = WorkoutResult & { day_index: number; logged_at: string; title: string };
export type Member = {
  user_id: string; first_name: string; last_name: string; goal: string;
  /** Lipsește la contul deschis din Telegram, până își adaugă omul unul. */
  email: string | null;
  group_status: 'none' | 'pending' | 'approved' | 'declined'; online: boolean;
  events: MemberEvent[];
  schedule_access?: boolean;
  /** Calea evenimentelor; lipsește doar înainte de migrarea celor trei căi, deci se citește ca activă. */
  events_access?: boolean;
  online_request?: 'none' | 'pending' | 'declined';
  event_visible?: boolean;
  registration_open?: boolean;
};
/** Pe unde află omul decizia organizatorilor. */
export const newsBy = (member: Pick<Member, 'email'>) => member.email ? 'un email' : 'un mesaj în Telegram';
export type Portal = Member & {
  schedule: { session_date: string; starts_at: string; location: string }[];
  starts_on: string; program: unknown; program_key: string | null; history: Entry[];
};

/** Panoul personal: antrenamentele, prezențele și rezultatele contului (`account_dashboard`). */
export type Training = {
  date: string; starts_at: string; at: string; location: string; status: 'scheduled' | 'cancelled';
  mine: 'yes' | 'no' | null; coming: string[];
};
export type ResultRow = { id: string; kind: string; seconds: number; done_on: string };
/** Un obiectiv al membrului și răspunsul organizatorilor. */
export type Goal = {
  id: string; text: string; achieved_at: string | null;
  reply: string | null; reply_by: string | null; replied_at: string | null;
  /** Obiectivul așa cum era când s-a scris răspunsul. */
  reply_to: string | null;
};
/** Un mesaj din conversația membrului cu organizatorii. */
export type MemberMessage = {
  id: string; text: string; created_at: string;
  /** Numele organizatorului; lipsește când a scris membrul. */
  author: string | null;
  /** De la un organizator și încă nevăzut în cont. */
  new: boolean;
  /** Antrenamentul despre care e mesajul. */
  date: string | null;
};
export type TrainingFeedback = {
  /** Ultimul antrenament la care omul a fost întrebat, cât se mai poate răspunde. */
  open: { session: string; date: string; effort: number | null } | null;
};
export type Dashboard = {
  user_id: string; linked: boolean; left_group: boolean; telegram_name: string | null; member_status: string | null; messages: boolean | null;
  member_since: string; goals: Goal[]; goal: number; upcoming: Training[]; trainings: { date: string; came: boolean }[];
  event: { number: number; starts_at: string } | null; results: ResultRow[];
  link: { code: string; bot_username: string | null } | null;
  /** Lipsește până la migrarea `dupa-antrenament`. */
  feedback?: TrainingFeedback;
  /** Lipsește până la migrarea `mesaje`, iar `null` înseamnă fără legătură cu grupul. */
  conversation?: MemberMessage[] | null;
};
export type DashAction = 'dashboard' | 'dash_answer' | 'dash_goal' | 'dash_result_add' | 'dash_result_delete'
  | 'dash_link' | 'dash_unlink' | 'dash_messages' | 'dash_feedback' | 'dash_goals' | 'dash_training' | 'dash_write' | 'dash_seen';

let client: InstanceType<typeof AuthClient> | undefined;
export const memberAuth = () => client ??= new AuthClient({
  url: SUPABASE.url + '/auth/v1',
  headers: { apikey: SUPABASE.publishableKey },
  storageKey: 'runlift-member',
  detectSessionInUrl: false,
});

export async function sendCode(email: string, ecran?: Ecran) {
  const captchaToken = await getTurnstileToken(ecran);
  const { error } = await memberAuth().signInWithOtp({
    email, options: { shouldCreateUser: true, captchaToken: captchaToken || undefined },
  });
  if (error) throw error;
}

export async function verifyCode(email: string, token: string) {
  const { data, error } = await memberAuth().verifyOtp({ email, token, type: 'email' });
  if (error || !data.session) throw error ?? new Error('no_session');
  return data.session.user.id;
}

type Action = 'read' | 'profile' | 'apply' | 'request_online' | 'program' | 'log' | 'start' | DashAction;
type Result<A> = A extends 'log' | 'start' ? {saved: true} : A extends DashAction ? Dashboard : Portal;
export async function memberRequest<A extends Action>(id: string, action: A, payload: object = {}, signal?: AbortSignal) {
  if (googleMembers) {
    const result = await googleRequest(id, action, payload, signal);
    return validateResult(id, action, result);
  }
  const { data: { session } } = await memberAuth().getSession();
  // Refuse stale UI actions if another tab changed the signed-in user.
  if (!session || session.user.id !== id) throw new Error('session_changed');
  const response = await fetch(SUPABASE.url + '/rest/v1/rpc/member_portal', {
    method: 'POST', signal, cache: 'no-store',
    headers: {
      apikey: SUPABASE.publishableKey, Authorization: 'Bearer ' + session.access_token,
      'Content-Profile': SUPABASE.schema, 'Content-Type': 'application/json',
    },
    body: JSON.stringify({ p_action: action, p_data: payload }),
  });
  if (!response.ok) throw new Error('member_request_failed');
  return validateResult(id, action, await response.json());
}

function validateResult<A extends Action>(id: string, action: A, result: Record<string,unknown>) {
  if (action === 'start' || action === 'log' ? result?.saved !== true : result?.user_id !== id) {
    throw new Error('invalid_result');
  }
  // Un server fără panou răspunde altfel la aceeași ușă; pagina arată eroarea, nu date goale.
  if ((action === 'dashboard' || action.startsWith('dash_')) && !(Array.isArray(result.upcoming) && Array.isArray(result.trainings) && Array.isArray(result.results))) {
    throw new Error('invalid_result');
  }
  return result as Result<A>;
}

export function useMember(page: 'read' | 'program') {
  const [id, setId] = useState<string | null>();
  const [member, setMember] = useState<Portal>();
  const [failed, setFailed] = useState(false);
  const retry = useRef<() => void>(() => {});
  const inflight = useRef<AbortController>(undefined);
  useEffect(() => {
    if (googleMembers) return watchGoogleMember(next => {
      setFailed(false);
      setId(next);
      if (!next) setMember(undefined);
    });
    const {data: {subscription}} = memberAuth().onAuthStateChange((_, session) => {
      setId(session?.user.id ?? null);
      if (!session) setMember(undefined);
    });
    return () => subscription.unsubscribe();
  }, []);
  useEffect(() => {
    if (!id) return;
    let pending: AbortController | undefined;
    const load = () => {
      pending?.abort();
      pending = new AbortController();
      inflight.current = pending;
      const {signal} = pending;
      void memberRequest(id, page, {}, signal).then(data => {
        if (!signal.aborted) { setMember(data); setFailed(false); }
      }).catch(() => {
        if (!signal.aborted) { setMember(undefined); setFailed(true); }
      });
    };
    retry.current = load;
    load();
    const focus = () => { if (!document.hidden) load(); };
    document.addEventListener('visibilitychange', focus);
    window.addEventListener('pageshow', focus);
    const timer = window.setInterval(focus, 60000);
    return () => {
      pending?.abort();
      document.removeEventListener('visibilitychange', focus);
      window.removeEventListener('pageshow', focus);
      window.clearInterval(timer);
    };
  }, [page, id]);
  return { signedOut: id === null, member: member?.user_id === id ? member : undefined,
    failed, reload: () => retry.current(),
    // O citire pornită înaintea unei acțiuni ar suprascrie rezultatul ei cu starea veche.
    setMember: (value: Portal) => { inflight.current?.abort(); setMember(value); } };
}
