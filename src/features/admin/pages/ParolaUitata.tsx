import { useCallback, useState } from 'react';
import type { FormEvent } from 'react';
import { InvalidTokenError } from '../../../shared/lib/rpc';
import { AccessLayout } from '../../../shared/ui/AccessLayout';
import { Button } from '../../../shared/ui/Button';
import { FormError, PasswordField } from '../../../shared/ui/Field';
import { GoogleLogin } from '../../../shared/ui/GoogleLogin';
import { adminLogout, setAdminPassword } from '../data/api';
import styles from './AdminLogin.module.css';

const erori: Record<string, string> = {
  length: 'Alege o parolă de cel puțin 12 caractere, nu mai lungă de 72.',
  member: 'Contul tău folosește parola de sportiv. O schimbi pe runlift.md/cont, din „Ai uitat parola?”.',
};

/** Parola nouă a unui administrator principal. Intrarea cu Google, făcută chiar acum, ține locul parolei vechi. */
export const ParolaUitata = ({ onLogin, onRenunta }: { onLogin: (token: string) => void; onRenunta: () => void }) => {
  const [token, setToken] = useState('');
  const [eroare, setEroare] = useState('');
  const [busy, setBusy] = useState(false);
  const google = useCallback((raspuns: { token: string } | { ticket: string; email: string }) => {
    if ('token' in raspuns) { setEroare(''); setToken(raspuns.token); }
    else setEroare('Contul Google nu e încă asociat cu parola ta, deci nu o poate înlocui. Cere ajutorul celui care administrează site-ul.');
  }, []);

  async function salveaza(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const parola = String(new FormData(e.currentTarget).get('parola') ?? '');
    setBusy(true); setEroare('');
    try {
      const raspuns = await setAdminPassword(token, parola);
      if (raspuns.saved) { onLogin(token); return; }
      setEroare(erori[raspuns.error ?? ''] ?? erori.length);
    } catch (err) {
      if (err instanceof InvalidTokenError) { setToken(''); setEroare('Confirmarea a expirat. Alege din nou contul Google.'); }
      else setEroare('Parola nu a fost salvată. Verifică conexiunea și încearcă din nou.');
    }
    setBusy(false);
  }

  return <AccessLayout admin>
    <form className={styles['admin-auth-form']} onSubmit={e => void salveaza(e)}>
      <div className={styles['admin-auth-head']}>
        <h1>Parolă nouă</h1>
        <p>{token ? 'Google te-a confirmat. Scrie parola nouă; celelalte sesiuni ale tale se închid.'
          : 'Confirmă cu contul Google asociat contului tău de organizator, apoi alegi parola nouă.'}</p>
      </div>
      {token && <PasswordField id="parola-noua" label="Parola nouă" name="parola" autoComplete="new-password" minLength={12} maxLength={72}
        hint="Cel puțin 12 caractere." required disabled={busy} />}
      {eroare && <FormError>{eroare}</FormError>}
      {token ? <Button compact type="submit" className={styles['admin-auth-submit']} disabled={busy}>{busy ? 'Se salvează…' : 'Salvează parola și intră'}</Button>
        : <GoogleLogin kind="admin" onSuccess={google} alone />}
      <button type="button" className={styles.manage} disabled={busy} onClick={() => {
        // Sesiunea deschisă pentru confirmare nu rămâne în urmă.
        if (token) void adminLogout(token).catch(() => {});
        onRenunta();
      }}>Înapoi la autentificare</button>
    </form>
  </AccessLayout>;
};
