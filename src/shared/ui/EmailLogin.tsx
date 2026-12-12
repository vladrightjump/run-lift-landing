import { useState, type FormEvent } from 'react';
import { googleMembers } from '../lib/memberAccess';
import { saveGoogleMember } from '../lib/googleMember';
import { GoogleLogin } from './GoogleLogin';
import { sendCode, verifyCode } from '../lib/member';
import styles from './EmailLogin.module.css';

export function EmailLogin({ address = '', sent = false, onVerified }: {
  address?: string; sent?: boolean; onVerified?: (userId: string) => void;
}) {
  const hpProps = {name:'website', tabIndex:-1, autoComplete:'off', hidden:true};
  const [email, setEmail] = useState(address);
  const [codeSent, setCodeSent] = useState(sent);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [resent, setResent] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    if (data.get('website')) return;
    const token = data.get('code');
    await run(typeof token === 'string' ? token.trim() : undefined);
  }
  async function run(code?: string) {
    if (busy) return;
    setBusy(true);
    setError('');
    setResent(false);
    try {
      if (code !== undefined) {
        const id = await verifyCode(email.trim(), code);
        onVerified?.(id);
      } else {
        await sendCode(email.trim());
        setResent(codeSent);
        setCodeSent(true);
      }
    } catch {
      setError(code !== undefined
        ? 'Codul nu a putut fi verificat. Încearcă din nou sau cere alt cod.'
        : 'Codul nu a putut fi trimis. Așteaptă un minut și încearcă din nou.');
    } finally { setBusy(false); }
  }
  if (googleMembers) return <section>
    <p>Continuă cu Gmail sau Google Workspace. La prima conectare îți creăm profilul Run + Lift.</p>
    <GoogleLogin kind="member" onSuccess={saveGoogleMember} />
  </section>;
  return <form className={styles.form} onSubmit={submit}>
    <input type="text" {...hpProps} />
    {codeSent ? <>
      <p>Am trimis un cod la <strong>{email}</strong>. Verifică și dosarul Spam.</p>
      <label>Cod din email
        <input key="code" name="code" inputMode="numeric" autoComplete="one-time-code" required
          pattern="[0-9]{6,10}" maxLength={10} placeholder="Introdu codul" />
      </label>
    </> : <>
      <p>Primești un cod pe email. Dacă e prima ta vizită, îți creăm contul când confirmi adresa.</p>
      <label>Adresa de email
        <input key="email" type="email" autoComplete="email" required value={email} readOnly={!!address}
          onChange={event => setEmail(event.target.value)} placeholder="nume@exemplu.md" />
      </label>
    </>}
    <button className={styles.submit} disabled={busy}>{busy ? 'Se verifică…' : codeSent ? 'Confirmă codul' : 'Trimite codul'} <span aria-hidden="true">→</span></button>
    {codeSent && <div>
      <button disabled={busy} type="button" onClick={() => void run()}>Retrimite codul</button>
      {!address && <button disabled={busy} type="button" onClick={() => { setCodeSent(false); setError(''); setResent(false); }}>Schimbă emailul</button>}
    </div>}
    {resent && <p role="status">Am trimis un cod nou.</p>}
    {error && <p role="alert">{error}</p>}
  </form>;
}
