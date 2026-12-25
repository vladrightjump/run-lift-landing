import styles from './AdminLogin.module.css';
import { useCallback, useState } from 'react';
import type { FormEvent } from 'react';
import { GoogleLogin } from '../../../shared/ui/GoogleLogin';
import { googleClientId } from '../../../shared/lib/memberAccess';
import { adminLogin, manageGoogle } from '../data/api';
import { AccessLayout } from '../../../shared/ui/AccessLayout';
import { Button } from '../../../shared/ui/Button';
import { ParolaUitata } from './ParolaUitata';

type Props = {
  onLogin: (token: string) => void;
  expirata?: boolean;
};

export const AdminLogin = ({ onLogin, expirata = false }: Props) => {
  const [error, setError] = useState('');
  const [shake, setShake] = useState(0);
  const [showPassword, setShowPassword] = useState(false);
  const [checking, setChecking] = useState(false);
  const [link, setLink] = useState<{ticket: string; email: string} | 'unlink'>();
  const [uitata, setUitata] = useState(false);
  const google = useCallback((result: {token:string} | {ticket:string; email:string}) => {
    setError('');
    if ('token' in result) onLogin(result.token);
    else setLink(result);
  }, [onLogin]);

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (checking) return;
    const fd = new FormData(e.currentTarget);
    const username = String(fd.get('utilizator') ?? '').trim();
    const password = String(fd.get('parola') ?? '');

    setChecking(true);
    setError('');
    try {
      const result = link ? await manageGoogle(username, password, link === 'unlink' ? null : link.ticket) : null;
      const token = link ? result?.token : await adminLogin(username, password);
      if (token) {
        onLogin(token);
        return;
      }
      if (result?.error === 'restricted') {
        setLink(undefined);
        setError('Asocierea nu este permisă. Folosește utilizatorul și parola.');
      } else if (result?.error === 'linked' || result?.error === 'expired') {
        setLink(undefined);
        setError(result.error === 'expired' ? 'Confirmarea a expirat. Alege din nou contul Google.'
          : 'Există deja o asociere. Elimină asocierea veche înainte de a o schimba.');
      } else setError('Utilizator sau parolă greșită. Încearcă din nou.');
    } catch {
      setError('Nu am putut contacta serverul. Verifică conexiunea.');
    }
    setChecking(false);
    setShake((n) => n + 1);
    window.setTimeout(() => setShake(0), 450);
  };

  if (uitata) return <ParolaUitata onLogin={onLogin} onRenunta={() => setUitata(false)} />;

  return (
    <AccessLayout admin>
        <form
          className={styles['admin-auth-form'] + (shake ? ' ' + styles.shake : '')}
          data-css={`admin-auth-form${shake ? ' shake' : ''}`}
          onSubmit={handleSubmit}
        >
          <div className={styles['admin-auth-head']} data-css={"admin-auth-head"}>
            <h1>{!link ? 'Autentificare' : link === 'unlink' ? 'Elimină asocierea' : 'Asociază contul'}</h1>
            {!link ? <p>{expirata ? 'Sesiunea a expirat. Intră din nou în cont.' : 'Acces doar pentru organizatori.'}</p>
              : link === 'unlink' ? <p>Confirmă parola pentru a elimina asocierea Google și a închide celelalte sesiuni.</p>
              : <p>Confirmă utilizatorul și parola de organizator pentru a asocia <strong>{link.email}</strong> acestui cont.</p>}
          </div>

          <label className={styles.field} data-css={`field${error ? ' invalid' : ''}`}>
            <span className={styles.label} data-css="label">Utilizator</span>
            <input
              name="utilizator"
              type="text"
              required
              placeholder={link ? 'Nume de utilizator' : 'Nume de utilizator sau email'}
              autoComplete="username"
              autoCapitalize="none"
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? 'admin-auth-error' : undefined}
            />
          </label>

          <div className={styles.field} data-css={`field${error ? ' invalid' : ''}`}>
            <label htmlFor="admin-password" className={styles.label} data-css="label">Parolă</label>
            <div className={styles['admin-password-wrap']} data-css={"admin-password-wrap"}>
              <input
                id="admin-password" name="parola"
                type={showPassword ? 'text' : 'password'}
                required
                placeholder="••••••••"
                autoComplete="current-password"
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? 'admin-auth-error' : undefined}
              />
              <button
                type="button"
                className={styles['admin-password-toggle']} data-css={"admin-password-toggle"}
                aria-label={showPassword ? 'Ascunde parola' : 'Arată parola'} aria-pressed={showPassword}
                onClick={() => setShowPassword((v) => !v)}
              >
                {showPassword ? 'Ascunde' : 'Arată'}
              </button>
            </div>
          </div>

          {error && (
            <p id="admin-auth-error" className={styles['admin-auth-error']} data-css={"admin-auth-error"} role="alert">
              <span className={styles['dot']} data-css={"dot"} />
              {error}
            </p>
          )}

          <Button compact type="submit" className={styles['admin-auth-submit']} data-css="admin-btn-accent admin-auth-submit" disabled={checking}>
            {checking ? 'Se verifică…' : link === 'unlink' ? 'Elimină asocierea și intră' : link ? 'Asociază și intră' : 'Intră în cont'}
          </Button>
          {googleClientId && <>
            {!link && <button type="button" disabled={checking} className={styles.manage} onClick={() => { setError(''); setUitata(true); }}>Ai uitat parola?</button>}
            {!link && <div className={styles.alt} inert={checking}><GoogleLogin kind="admin" onSuccess={google} /></div>}
            <button type="button" disabled={checking} className={styles.manage} onClick={() => {
              setError(''); setLink(link ? undefined : 'unlink');
            }}>{link ? 'Renunță' : 'Elimină asocierea cu Google'}</button>
          </>}
        </form>

    </AccessLayout>
  );
};
