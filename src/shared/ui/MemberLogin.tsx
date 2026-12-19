import { useEffect, useState, type FormEvent } from 'react';
import { SUPABASE } from '../lib/backend';
import { saveGoogleMember, sessionExpired } from '../lib/googleMember';
import { getTurnstileToken, isTurnstileError } from '../lib/turnstile';
import { GoogleLogin } from './GoogleLogin';
import styles from './MemberLogin.module.css';

const titles = {
  login:'Intră în cont', register:'Creează un cont', confirm:'Verifică emailul',
  recover:'Ai uitat parola?', reset:'Parolă nouă',
};
const actions = {
  login:'Intră în cont', register:'Trimite codul', confirm:'Creează contul',
  recover:'Trimite codul', reset:'Salvează parola',
};
const errors: Record<string,string> = {
  credentials:'Email sau parolă incorectă. Verifică datele sau resetează parola.',
  password:'Alege o parolă de 12 până la 128 de caractere.',
  code:'Codul nu este valid sau a expirat. Verifică ultimul email sau cere un cod nou.',
  limit:'Prea multe încercări. Așteaptă câteva minute și încearcă din nou.',
  captcha:'Verificarea de securitate a eșuat. Reîncarcă pagina și încearcă din nou.',
  invalid:'Verifică adresa de email și încearcă din nou.',
  unavailable:'Nu am putut finaliza cererea. Încearcă din nou în câteva momente.',
};
type Step = keyof typeof titles;

export function MemberLogin({page=false, join=false}: {page?:boolean;join?:boolean}) {
  const [step,setStep] = useState<Step>('login');
  const [email,setEmail] = useState('');
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [visible,setVisible] = useState(false);
  const [seconds,setSeconds] = useState(0);
  const [resent,setResent] = useState(false);
  const [expired] = useState(sessionExpired);
  const hpProps = {name:'website',tabIndex:-1,autoComplete:'off',hidden:true};
  const entering = step==='login';
  const verifying = step==='confirm' || step==='reset';
  const sending = step==='register' || step==='recover';
  const Heading = page ? 'h1' : 'h2';
  const invalid = error ? {'aria-invalid':true, 'aria-describedby':'member-error'} as const : {};
  useEffect(()=>{
    if (!seconds) return;
    const id = window.setTimeout(()=>setSeconds(seconds-1),1000);
    return ()=>window.clearTimeout(id);
  },[seconds]);
  function change(next:Step) {
    setStep(next); setError(''); setVisible(false); setResent(false);
  }
  async function request(action:Step, form?:FormData) {
    if (busy) return;
    setBusy(true); setError(''); setResent(false);
    try {
      const challenge = await getTurnstileToken();
      const response = await fetch(SUPABASE.url+'/functions/v1/member-login',{
        method:'POST',cache:'no-store',headers:{apikey:SUPABASE.publishableKey,'Content-Type':'application/json'},
        body:JSON.stringify({action,email:email.trim(),challenge,password:form?.get('password'),otp:form?.get('otp')}),
      });
      const data = await response.json();
      if (!response.ok) {
        setError(entering && data.error==='password' ? errors.credentials : errors[data.error] || errors.unavailable);
        return;
      }
      if (data.sent && (action==='register' || action==='recover')) {
        change(action==='register'?'confirm':'reset');
        setSeconds(60); setResent(verifying);
      } else saveGoogleMember(data);
    } catch (err) { setError(isTurnstileError(err) ? errors.captcha : errors.unavailable); }
    finally { setBusy(false); }
  }
  function submit(e:FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    if (!data.get('website')) void request(step,data);
  }
  return <div className={styles.login}>
    <header>
      <Heading>{titles[step]}</Heading>
      {verifying ? <p>Verifică mesajul trimis la <strong>{email}</strong>. Codul este valabil 10 minute. Verifică și dosarul Spam.</p>
        : entering ? <p>{expired ? 'Sesiunea a expirat. Intră din nou în cont.' : join ? 'Conectează-te pentru a solicita acces în grup.' : 'Folosește emailul și parola pentru a deschide profilul.'}</p>
        : step==='register' ? <p>Confirmă adresa de email o singură dată, apoi alege o parolă pentru contul tău.</p>
        : <p>Introdu adresa contului tău ca să primești codul pentru resetarea parolei.</p>}
    </header>
    <form key={step} onSubmit={submit}>
      <input type="text" {...hpProps} />
      {verifying ? <>
        <input type="hidden" name="email" autoComplete="username" value={email} />
        <label>Cod din email
          <input name="otp" type="text" className={styles.code} autoComplete="one-time-code" inputMode="numeric"
            pattern="[0-9]{6}" placeholder="000000" maxLength={6} required {...invalid} />
        </label>
      </> : <label>Adresa de email
        <input type="email" name="email" autoComplete="username" autoCapitalize="none" required maxLength={254}
          placeholder="nume@exemplu.md" value={email} onChange={e=>setEmail(e.target.value)} readOnly={busy} {...invalid}/>
      </label>}
      {!sending && <div>
        <div className={styles.line}>
          <label htmlFor="member-pass">{entering?'Parolă':'Parolă nouă'}</label>
          {entering && <button type="button" onClick={()=>change('recover')} disabled={busy}>Ai uitat parola?</button>}
        </div>
        <div className={styles.password}>
          <input id="member-pass" type={visible?'text':'password'} autoComplete={entering?'current-password':'new-password'}
            name="password" required minLength={entering?1:12} maxLength={128} placeholder={entering?'••••••••':''}
            aria-invalid={error ? true : undefined}
            aria-describedby={[!entering && 'member-pass-hint', error && 'member-error'].filter(Boolean).join(' ') || undefined} />
          <button type="button" aria-label={visible?'Ascunde parola':'Arată parola'} aria-pressed={visible} onClick={()=>setVisible(!visible)}>
            <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
              <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>
              {visible && <path d="M3 3 21 21"/>}
            </svg>
          </button>
        </div>
        {!entering && <p id="member-pass-hint" className={styles.hint}>Cel puțin 12 caractere. O frază ușor de reținut e mai sigură decât un cuvânt scurt.</p>}
      </div>}
      {error && <p id="member-error" role="alert">{error}</p>}
      {resent && <p role="status">Am trimis un cod nou.</p>}
      <button className={styles.submit} disabled={busy}>
        {busy ? 'Se verifică…' : actions[step]}<span aria-hidden="true">→</span>
      </button>
    </form>
    {verifying && <div className={styles.line}>
      <button disabled={busy} onClick={()=>change(step==='reset'?'recover':'register')}>Schimbă emailul</button>
      <button disabled={busy||seconds>0} onClick={()=>void request(step==='reset'?'recover':'register')}>
        Retrimite codul{seconds>0 && ' ('+seconds+' s)'}
      </button>
    </div>}
    {(entering || step==='register') && <div className={styles.alt} inert={busy}>
      <GoogleLogin kind="member" onSuccess={saveGoogleMember}/>
    </div>}
    <div className={styles.switch}>
      {entering ? <>Nu ai cont? <button onClick={()=>change('register')} disabled={busy}>Creează un cont</button></>
        : <button onClick={()=>change('login')} disabled={busy}>Înapoi la conectare</button>}
    </div>
  </div>;
}
