import { InvalidTokenError, rpc } from './rpc';

const key = 'runlift-google-member';
/** Pus când serverul refuză tokenul, ca formularul de login să spună că sesiunea a expirat. */
const expiredKey = 'runlift-session-expired';

export function sessionExpired() {
  try { return sessionStorage.getItem(expiredKey) === '1'; } catch { return false; }
}
type Session = {token: string; user_id: string};

function read() {
  try {
    const session = JSON.parse(localStorage.getItem(key) ?? 'null');
    if (session?.token && session.user_id) return session as Session;
  } catch { /* unavailable or cleared */ }
  return null;
}

/** Sesiunea deschisă acum, pentru formularul care își leagă înscrierea de cont. */
export const currentMemberToken = () => read()?.token;

export function saveGoogleMember(value: {token: string; user_id?: string} | {ticket: string}) {
  if (!('token' in value) || !value.user_id) throw new Error('invalid_session');
  localStorage.setItem(key, JSON.stringify({token:value.token, user_id:value.user_id}));
  try { sessionStorage.removeItem(expiredKey); } catch { /* unavailable */ }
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

function clear(token: string, expired = false) {
  if (read()?.token === token) {
    if (expired) try { sessionStorage.setItem(expiredKey, '1'); } catch { /* unavailable */ }
    localStorage.removeItem(key);
    window.dispatchEvent(new Event(key));
  }
}

/** Tokenul sesiunii, doar pentru contul afișat: altă filă putea schimba între timp omul conectat. */
export function memberToken(id: string) {
  const session = read();
  if (!session || session.user_id !== id) throw new Error('session_changed');
  return session.token;
}

/** Salvează sesiunea nouă, apoi o închide pe cea dinainte. Dacă închiderea pică, expiră singură. */
export function replaceGoogleMember(value: Session) {
  const old = read();
  saveGoogleMember(value);
  if (old && old.token !== value.token) {
    void rpc('google_member', { p_token: old.token, p_action: 'logout', p_data: {} }).catch(() => {});
  }
}

export async function googleRequest(id: string, action: string, payload: object, signal?: AbortSignal) {
  const token = memberToken(id);
  try {
    return await rpc<Record<string, unknown>>('google_member', {
      p_token: token, p_action: action, p_data: payload,
    }, signal);
  } catch (error) {
    if (error instanceof InvalidTokenError) clear(token, true);
    throw error;
  }
}

export async function signOutGoogle() {
  const session = read();
  if (!session) return;
  try { await googleRequest(session.user_id, 'logout', {}); }
  finally { clear(session.token); }
}
