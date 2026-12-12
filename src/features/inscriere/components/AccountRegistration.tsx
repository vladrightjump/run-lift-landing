import { lazy, Suspense, useEffect, useState, type RefObject } from 'react';
import type { useRegistration } from '../hooks/useRegistration';
import styles from './AccountRegistration.module.css';

const EmailLogin = lazy(async () => ({default: (await import('../../../shared/ui/EmailLogin')).EmailLogin}));

export function AccountChoice({ formRef }: { formRef: RefObject<HTMLFormElement | null> }) {
  const [address,setAddress] = useState('');
  useEffect(() => {
    let active = true;
    async function prefill() {
      if (!localStorage.getItem('runlift-member')) return;
      const { memberAuth, memberRequest } = await import('../../../shared/lib/member');
      const { data: {session} } = await memberAuth().getSession();
      if (!session || !active) return;
      const member = await memberRequest(session.user.id,'read');
      if (!active) return;
      setAddress(member.email);
      for (const [name,value] of Object.entries({prenume:member.first_name,nume:member.last_name,email:member.email})) {
        const field = formRef.current?.elements.namedItem(name);
        if (field instanceof HTMLInputElement && !field.value) field.value = value;
      }
    }
    void prefill().catch(() => {});
    return () => {active=false;};
  },[formRef]);
  return address ? <p className={styles.choice}>Înscrierile cu {address} apar în <a href="/cont">contul tău</a>.</p>
    : <fieldset className={styles.choice}>
      <legend>Cont Run + Lift</legend>
      <label><input type="radio" name="account" value="create" defaultChecked /> Creează cont sau conectează-mă printr-un cod pe email</label>
      <label><input type="radio" name="account" value="guest" /> Continuă fără conectare</label>
    </fieldset>;
}

export function AccountActivation({activation}: {activation:NonNullable<ReturnType<typeof useRegistration>['activation']>}) {
  const [sent,setSent] = useState<boolean>();
  const [status,setStatus] = useState<'code'|'saving'|'saved'|'error'>('code');
  useEffect(() => { void activation.sent.then(setSent); },[activation]);
  async function finish(id:string) {
    setStatus('saving');
    const {memberRequest} = await import('../../../shared/lib/member');
    const member = await memberRequest(id,'read');
    if (!member.first_name && !member.last_name && member.email.toLowerCase() === activation.email.toLowerCase()) {
      await memberRequest(id,'profile',{first_name:activation.first,last_name:activation.last,goal:member.goal});
    }
    setStatus('saved');
  }
  if (status === 'saving') return <p role="status">Se pregătește profilul…</p>;
  if (status !== 'code') return <>
    {status === 'error' && <p role="alert">Email confirmat. Verifică datele profilului în cont.</p>}
    <a className={styles.account} href="/cont">Vezi contul și înscrierile →</a>
  </>;
  if (sent === undefined) return <p role="status">Se pregătește conectarea…</p>;
  return <Suspense fallback={<p>Se încarcă…</p>}>
    {!sent && <p>Înscrierea rămâne valabilă. Poți solicita un cod mai jos sau poți deschide <a href="/cont">contul tău</a>.</p>}
    <EmailLogin address={activation.email} sent={sent} onVerified={id=>void finish(id).catch(()=>setStatus('error'))} />
  </Suspense>;
}
