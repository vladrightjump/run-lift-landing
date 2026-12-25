import { SUPABASE } from '../../../shared/lib/backend';
import { getTurnstileToken } from '../../../shared/lib/turnstile';
import { rpc } from '../../../shared/lib/rpc';

/** Autentificare — întoarce token-ul de sesiune sau null la credențiale greșite. */
export async function adminLogin(username: string, password: string): Promise<string | null> {
  if (!username.includes('@')) return rpc<string | null>('admin_login', { p_username: username, p_password: password });
  const challenge = await getTurnstileToken();
  const response = await fetch(SUPABASE.url + '/functions/v1/member-login', {
    method:'POST', cache:'no-store', headers:{apikey:SUPABASE.publishableKey, 'Content-Type':'application/json'},
    body:JSON.stringify({action:'admin', email:username, password, challenge}),
  });
  if (!response.ok) return null;
  return (await response.json()).token ?? null;
}

export { getStoredToken, storeToken, clearStoredToken } from '../../../shared/lib/adminToken';

export const checkToken = (token: string, signal?: AbortSignal): Promise<boolean> =>
  rpc<boolean>('admin_check_token', { p_token: token }, signal);

export const adminLogout = (token: string): Promise<void> =>
  rpc<void>('admin_logout', { p_token: token });

/** Cere o intrare făcută în ultimele 10 minute. */
export const setAdminPassword = (token: string, password: string) =>
  rpc<{ saved?: boolean; error?: string }>('admin_set_password', { p_token: token, p_password: password });

export const manageGoogle = (username: string, password: string, ticket: string | null) =>
  rpc<{token?: string; error?: string}>('google_manage', {
    p_username: username, p_password: password, p_action: ticket ? 'link' : 'unlink', p_ticket: ticket,
  });
