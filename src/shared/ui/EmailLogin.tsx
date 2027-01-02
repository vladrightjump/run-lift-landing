import { useRef, useState, type FormEvent } from 'react';
import { googleMembers } from '../lib/memberAccess';
import { sendCode, verifyCode } from '../lib/member';
import { ecranulLui } from '../lib/turnstile';
import { Button } from './Button';
import { Field, FormError } from './Field';
import { MemberLogin } from './MemberLogin';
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
  const formular = useRef<HTMLFormElement>(null);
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
        await sendCode(email.trim(), ecranulLui(formular.current));
        setResent(codeSent);
        setCodeSent(true);
      }
    } catch {
      setError(code !== undefined
        ? 'Codul nu a putut fi verificat. Încearcă din nou sau cere alt cod.'
        : 'Codul nu a putut fi trimis. Așteaptă un minut și încearcă din nou.');
    } finally { setBusy(false); }
  }
  if (googleMembers) return <MemberLogin />;
  return <form ref={formular} className={styles.form} onSubmit={submit}>
    <input type="text" {...hpProps} />
    {codeSent ? <>
      <p>Am trimis un cod la <strong>{email}</strong>. Verifică și dosarul Spam.</p>
      <Field compact key="code" label="Cod din email" name="code" inputMode="numeric" autoComplete="one-time-code" required
        pattern="[0-9]{6,10}" maxLength={10} placeholder="Introdu codul" />
    </> : <>
      <p>Primești un cod pe email. Dacă e prima ta vizită, îți creăm contul când confirmi adresa.</p>
      <Field compact key="email" label="Adresa de email" type="email" autoComplete="email" required value={email} readOnly={!!address}
        onChange={event => setEmail(event.target.value)} placeholder="nume@exemplu.md" />
    </>}
    <Button compact type="submit" className={styles.submit} disabled={busy}>{busy ? 'Se verifică…' : codeSent ? 'Confirmă codul' : 'Trimite codul'} <span aria-hidden="true">→</span></Button>
    {codeSent && <div className={styles.line}>
      <Button variant="link" disabled={busy} onClick={() => void run()}>Retrimite codul</Button>
      {!address && <Button variant="link" disabled={busy} onClick={() => { setCodeSent(false); setError(''); setResent(false); }}>Schimbă emailul</Button>}
    </div>}
    {resent && <p role="status">Am trimis un cod nou.</p>}
    {error && <FormError>{error}</FormError>}
  </form>;
}
