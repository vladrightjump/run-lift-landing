import { lazy, Suspense, useEffect, useState, type RefObject } from 'react';
import { googleMembers } from '../../../shared/lib/memberAccess';
import { watchGoogleMember } from '../../../shared/lib/googleMember';
import type { useRegistration } from '../hooks/useRegistration';
import styles from './AccountRegistration.module.css';

const EmailLogin = lazy(async () => ({default: (await import('../../../shared/ui/EmailLogin')).EmailLogin}));
const MemberLogin = lazy(async () => ({default: (await import('../../../shared/ui/MemberLogin')).MemberLogin}));

type ChoiceProps = { formRef: RefObject<HTMLFormElement | null> };
export const AccountChoice = (props: ChoiceProps) => googleMembers ? <AccountOptIn /> : <EmailCodeChoice {...props} />;

/** Nebifat: nimeni nu primește un cont pe care nu l-a cerut. */
function AccountOptIn() {
  const [member,setMember] = useState<string | null>(null);
  useEffect(() => watchGoogleMember(setMember),[]);
  return member ? <p className={styles.choice}>Ești conectat. Înscrierile făcute cu emailul contului apar în <a href="/cont">contul tău</a>.</p>
    : <div className={styles.choice}>
      <label><input type="checkbox" name="account" value="create" /> Creează-mi și un cont: îmi văd evenimentele și pot cere acces în grup. (opțional)</label>
    </div>;
}

function EmailCodeChoice({ formRef }: ChoiceProps) {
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
      setAddress(member.email ?? '');
      for (const [name,value] of Object.entries({prenume:member.first_name,nume:member.last_name,email:member.email ?? ''})) {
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
    if (!member.first_name && !member.last_name && member.email?.toLowerCase() === activation.email.toLowerCase()) {
      await memberRequest(id,'profile',{first_name:activation.first,last_name:activation.last,goal:member.goal});
    }
    setStatus('saved');
  }
  if (status === 'saving') return <p role="status">Se pregătește profilul…</p>;
  if (status !== 'code') return <>
    {googleMembers && status === 'saved' && <p role="status">Contul tău e gata. Data viitoare intri cu emailul și parola.</p>}
    {status === 'error' && <p role="alert">Email confirmat. Verifică datele profilului în cont.</p>}
    <a className={styles.account} href="/cont">Vezi contul și înscrierile →</a>
  </>;
  const verified = (id:string) => void finish(id).catch(()=>setStatus('error'));
  if (sent === undefined) return <p role="status">Se pregătește conectarea…</p>;
  return <Suspense fallback={<p>Se încarcă…</p>}>
    {googleMembers ? <MemberLogin signup={{email:activation.email, sent, onSuccess:verified}} /> : <>
      {!sent && <p>Înscrierea rămâne valabilă. Poți solicita un cod mai jos sau poți deschide <a href="/cont">contul tău</a>.</p>}
      <EmailLogin address={activation.email} sent={sent} onVerified={verified} />
    </>}
  </Suspense>;
}
