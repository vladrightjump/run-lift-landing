import { InvalidTokenError, rpc } from './rpc';

const key = 'runlift-google-member';
type Session = {token: string; user_id: string};

function read() {
  try {
    const session = JSON.parse(localStorage.getItem(key) ?? 'null');
    if (session?.token && session.user_id) return session as Session;
  } catch { /* unavailable or cleared */ }
  return null;
}

export function saveGoogleMember(value: {token: string; user_id?: string} | {ticket: string}) {
  if (!('token' in value) || !value.user_id) throw new Error('invalid_session');
  localStorage.setItem(key, JSON.stringify({token:value.token, user_id:value.user_id}));
  window.dispatchEvent(new Event(key));
}

export function watchGoogleMember(update: (id: string | null) => void) {
  const refresh = () => update(read()?.user_id ?? null);
  window.addEventListener(key, refresh);
  const storage = (e: StorageEvent) => { if (!e.key || e.key === key) refresh(); };
  window.addEventListener('storage', storage);
  refresh();
  return () => {
    window.removeEventListener(key, refresh);
    window.removeEventListener('storage', storage);
  };
}

function clear(token: string) {
  if (read()?.token === token) {
    localStorage.removeItem(key);
    window.dispatchEvent(new Event(key));
  }
}

export async function googleRequest(id: string, action: string, payload: object, signal?: AbortSignal) {
  const session = read();
  if (!session || session.user_id !== id) throw new Error('session_changed');
  try {
    return await rpc<Record<string, unknown>>('google_member', {
      p_token: session.token, p_action: action, p_data: payload,
    }, signal);
  } catch (error) {
    if (error instanceof InvalidTokenError) clear(session.token);
    throw error;
  }
}

export async function signOutGoogle() {
  const session = read();
  if (!session) return;
  try { await googleRequest(session.user_id, 'logout', {}); }
  finally { clear(session.token); }
}
