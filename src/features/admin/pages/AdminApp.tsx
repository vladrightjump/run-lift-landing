import { useQuery } from '@tanstack/react-query';
import adminStyles from '../components/AdminStyles.module.css';
import publicForm from '../../../shared/ui/PublicForm.module.css';
import styles from './AdminApp.module.css';
import { useCallback, useEffect, useId, useState } from 'react';
import { AdminLogin } from './AdminLogin';
import { RadacinaAdmin } from '../components/RadacinaAdmin';
import { AdminDashboard } from './AdminDashboard';
import { adminLogout, checkToken, clearStoredToken, getStoredToken, storeToken } from '../data/api';

type Session =
  | { status: 'checking' }
  // `expirata`: serverul a refuzat tokenul, deci login-ul spune de ce a cerut din nou datele.
  | { status: 'anonymous'; expirata?: boolean }
  // `salvat`: tokenul chiar a ajuns în stocarea browserului. Când stocarea e blocată,
  // sesiunea trăiește doar în pagină și lipsa tokenului nu înseamnă deconectare.
  | { status: 'authenticated'; token: string; salvat: boolean };

/**
 * Backoffice-ul (/admin): validează token-ul salvat la încărcare,
 * apoi arată login-ul sau dashboard-ul.
 */
export const AdminApp = () => (
  <RadacinaAdmin>
    <SesiuneAdmin />
  </RadacinaAdmin>
);

const SesiuneAdmin = () => {
  const [session, setSession] = useState<Session>(() => {
    const token = getStoredToken();
    return token ? { status: 'checking' } : { status: 'anonymous' };
  });

  const sessionId = useId();
  const tokenDeVerificat = session.status === 'checking' ? getStoredToken() : null;
  const verificare = useQuery({
    queryKey: ['admin-session', sessionId, tokenDeVerificat],
    queryFn: async ({ signal }) => ({ valid: await checkToken(tokenDeVerificat!, signal) }),
    enabled: session.status === 'checking' && tokenDeVerificat !== null,
    gcTime: 0,
  });
  useEffect(() => {
    if (session.status !== 'checking') return;
    if (!tokenDeVerificat) {
      setSession({ status: 'anonymous' });
    } else if (verificare.isSuccess) {
      if (verificare.data?.valid) setSession({ status: 'authenticated', token: tokenDeVerificat, salvat: true });
      else { clearStoredToken(); setSession({ status: 'anonymous', expirata: true }); }
    } else if (verificare.isError) {
      // API indisponibil — nu ștergem token-ul, dar cerem login din nou.
      setSession({ status: 'anonymous' });
    }
  }, [session.status, tokenDeVerificat, verificare.isSuccess, verificare.isError, verificare.data]);
  useEffect(() => {
    if (session.status !== 'authenticated') return;
    const inchideDacaSaSchimbat = () => {
      if (getStoredToken() !== session.token) setSession({ status: 'anonymous' });
    };
    const changed = (event: StorageEvent) => {
      if (event.key !== null && event.key !== 'runlift_admin_token') return;
      inchideDacaSaSchimbat();
    };
    window.addEventListener('storage', changed);
    // Panoul se vede înainte să ruleze efectul: o schimbare din altă filă venită
    // între timp n-a avut cine s-o audă, așa că o căutăm o dată aici.
    if (session.salvat) inchideDacaSaSchimbat();
    return () => window.removeEventListener('storage', changed);
  }, [session]);

  const handleLogin = useCallback((token: string) => {
    storeToken(token);
    setSession({ status: 'authenticated', token, salvat: getStoredToken() === token });
  }, []);

  const handleLogout = useCallback(() => {
    if (session.status !== 'authenticated') return;
    void adminLogout(session.token).catch(() => {});
    if (getStoredToken() === session.token) clearStoredToken();
    setSession({ status: 'anonymous' });
  }, [session]);

  const handleExpired = useCallback(() => {
    if (session.status !== 'authenticated') return;
    if (getStoredToken() === session.token) clearStoredToken();
    setSession({ status: 'anonymous', expirata: true });
  }, [session]);

  if (session.status === 'checking') {
    return (
      <main className={adminStyles['admin-auth']} data-css="admin-auth">
        <div className={`${publicForm['form-loading']} ` + styles['admin-checking']} data-css="form-loading admin-checking">
          <div className={publicForm['spinner']} data-css="spinner" />
          <div className={publicForm['label']} data-css="label">Se verifică sesiunea…</div>
        </div>
      </main>
    );
  }

  if (session.status === 'anonymous') {
    return <AdminLogin onLogin={handleLogin} expirata={session.expirata} />;
  }

  return <AdminDashboard token={session.token} onLogout={handleLogout} onExpired={handleExpired} />;
};
