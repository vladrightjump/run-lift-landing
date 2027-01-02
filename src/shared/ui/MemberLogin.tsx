import { useEffect, useRef, useState, type FormEvent } from 'react';
import { saveGoogleMember, sessionExpired } from '../lib/googleMember';
import { memberLogin, memberLoginMessage, type MemberAction } from '../lib/memberLogin';
import { ecranulLui } from '../lib/turnstile';
import { Button } from './Button';
import { Field, FormError, PasswordField } from './Field';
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

/** Contul creat la înscriere: adresa e cea din formular, iar primul cod a fost deja cerut. */
type Signup = {email:string; sent:boolean; onSuccess:(userId:string)=>void};

export function MemberLogin({page=false, join=false, signup}: {page?:boolean;join?:boolean;signup?:Signup}) {
  const [step,setStep] = useState<MemberAction>(signup ? 'confirm' : 'login');
  const [email,setEmail] = useState(signup?.email ?? '');
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState(signup && !signup.sent ? 'Nu am putut trimite codul. Cere unul nou mai jos.' : '');
  const [seconds,setSeconds] = useState(signup?.sent ? 60 : 0);
  const [resent,setResent] = useState(false);
  const [sent,setSent] = useState(signup?.sent);
  const [expired] = useState(sessionExpired);
  const radacina = useRef<HTMLDivElement>(null);
  const hpProps = {name:'website',tabIndex:-1,autoComplete:'off',hidden:true};
  const entering = step==='login';
  const verifying = step==='confirm' || step==='reset';
  const sending = step==='register' || step==='recover';
  const Heading = page ? 'h1' : 'h2';
  const wrong = error ? {invalid:true, 'aria-describedby':'member-error'} as const : {};
  useEffect(()=>{
    if (!seconds) return;
    const id = window.setTimeout(()=>setSeconds(seconds-1),1000);
    return ()=>window.clearTimeout(id);
  },[seconds]);
  function change(next:MemberAction) {
    setStep(next); setError(''); setResent(false);
  }
  async function request(action:MemberAction, form?:FormData) {
    if (busy) return;
    setBusy(true); setError(''); setResent(false);
    try {
      const data = await memberLogin(action,email,{password:form?.get('password'),otp:form?.get('otp'),ecran:ecranulLui(radacina.current)});
      if ('sent' in data) {
        change(action==='register'?'confirm':'reset');
        setSeconds(60); setResent(verifying); setSent(true);
      } else {
        saveGoogleMember(data);
        signup?.onSuccess(data.user_id);
      }
    } catch (err) { setError(memberLoginMessage(err)); }
    finally { setBusy(false); }
  }
  function submit(e:FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    if (!data.get('website')) void request(step,data);
  }
  return <div ref={radacina} className={styles.login}>
    <header>
      <Heading className={signup && styles.signup}>{signup ? 'Creează-ți contul' : titles[step]}</Heading>
      {signup ? <p>Înscrierea ta e salvată.{sent && <> Codul pentru cont vine separat la <strong>{email}</strong>, în emailul „Run + Lift · Confirmă adresa de email”. Este valabil 10 minute. Verifică și dosarul Spam.</>}</p>
        : verifying ? <p>Verifică mesajul trimis la <strong>{email}</strong>. Codul este valabil 10 minute. Verifică și dosarul Spam.</p>
        : entering ? <p>{expired ? 'Sesiunea a expirat. Intră din nou în cont.' : join ? 'Conectează-te pentru a solicita acces în grup.' : 'Folosește emailul și parola pentru a deschide profilul.'}</p>
        : step==='register' ? <p>Confirmă adresa de email o singură dată, apoi alege o parolă pentru contul tău.</p>
        : <p>Introdu adresa contului tău ca să primești codul pentru resetarea parolei.</p>}
    </header>
    <form key={step} onSubmit={submit}>
      <input type="text" {...hpProps} />
      {verifying ? <>
        <input type="hidden" name="email" autoComplete="username" value={email} />
        <Field compact label="Cod din email" name="otp" type="text" className={styles.code} autoComplete="one-time-code"
          inputMode="numeric" pattern="[0-9]{6}" placeholder="000000" maxLength={6} required {...wrong} />
      </> : <Field compact label="Adresa de email" type="email" name="email" autoComplete="username" autoCapitalize="none"
        required maxLength={254} placeholder="nume@exemplu.md" value={email} onChange={e=>setEmail(e.target.value)} readOnly={busy} {...wrong} />}
      {!sending && <PasswordField id="member-pass" label={entering?'Parolă':'Parolă nouă'} name="password" required
        autoComplete={entering?'current-password':'new-password'} minLength={entering?1:12} maxLength={128}
        placeholder={entering?'••••••••':''} {...wrong}
        hint={entering ? undefined : 'Cel puțin 12 caractere. O frază ușor de reținut e mai sigură decât un cuvânt scurt.'}
        action={entering && <Button variant="link" onClick={()=>change('recover')} disabled={busy}>Ai uitat parola?</Button>} />}
      {error && <FormError id="member-error">{error}</FormError>}
      {resent && <p role="status">Am trimis un cod nou.</p>}
      <Button compact type="submit" className={styles.submit} disabled={busy}>
        {busy ? 'Se verifică…' : actions[step]}<span aria-hidden="true">→</span>
      </Button>
    </form>
    {verifying && <div className={styles.line}>
      {!signup && <Button variant="link" disabled={busy} onClick={()=>change(step==='reset'?'recover':'register')}>Schimbă emailul</Button>}
      <Button variant="link" disabled={busy||seconds>0} onClick={()=>void request(step==='reset'?'recover':'register')}>
        Retrimite codul{seconds>0 && ' ('+seconds+' s)'}
      </Button>
    </div>}
    {(entering || step==='register') && <div className={styles.alt} inert={busy}>
      <GoogleLogin kind="member" rotund={page} onSuccess={saveGoogleMember}/>
    </div>}
    <div className={styles.switch}>
      {signup ? <>Ai deja cont? <a href="/cont">Intră în cont</a></>
        : entering ? <>Nu ai cont? <Button variant="link" onClick={()=>change('register')} disabled={busy}>Creează un cont</Button></>
        : <Button variant="link" onClick={()=>change('login')} disabled={busy}>Înapoi la conectare</Button>}
    </div>
  </div>;
}
