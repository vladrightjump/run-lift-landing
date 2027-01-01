import { lazy, Suspense, useEffect, useState } from 'react';
import { googleMembers } from '../../../shared/lib/memberAccess';
import { watchGoogleMember } from '../../../shared/lib/googleMember';
import type { useRegistration } from '../hooks/useRegistration';
import { useCampNecontrolat } from '../hooks/useCampNecontrolat';
import styles from './AccountRegistration.module.css';

const EmailLogin = lazy(async () => ({default: (await import('../../../shared/ui/EmailLogin')).EmailLogin}));
const MemberLogin = lazy(async () => ({default: (await import('../../../shared/ui/MemberLogin')).MemberLogin}));

type ChoiceProps = { reg: ReturnType<typeof useRegistration> };
export const AccountChoice = (props: ChoiceProps) => googleMembers ? <AccountOptIn {...props} /> : <EmailCodeChoice {...props} />;

const readMember = async (id: string) => (await import('../../../shared/lib/member')).memberRequest(id, 'read');

const dinCont = (member: Awaited<ReturnType<typeof readMember>>) =>
  ({ prenume:member.first_name, nume:member.last_name, email:member.email ?? '' });

/** Nebifat: nimeni nu primește un cont pe care nu l-a cerut. */
function AccountOptIn({ reg: { ciorna, scrie, contAreLoc, citireNoua, urmeazaContul } }: ChoiceProps) {
  const [member,setMember] = useState<string | null>(null);
  const bifat = ciorna.account === 'create';
  const bifa = useCampNecontrolat('checked', bifat);
  useEffect(() => watchGoogleMember((id) => { setMember(id); urmeazaContul(id); }),[urmeazaContul]);
  useEffect(() => {
    if (!member) return;
    let active = true;
    const raspunde = citireNoua();
    // Fără răspuns rămâne ce se știa: formularul se completează de mână, ca înainte.
    void readMember(member).then((account) => {
      if (!active) return;
      // Cine are deja un loc completează acum pentru altcineva, deci datele lui nu se arată.
      const areLoc = account.events?.some((e) => e.current !== false && e.status !== 'withdrawn') ?? false;
      raspunde({ id:member, areLoc, date:dinCont(account) });
    }).catch(() => {});
    return () => { active = false; };
  },[member,citireNoua]);
  if (member && contAreLoc) return <p className={styles.choice}>Ai deja o înscriere la acest eveniment, o vezi în <a href="/cont">contul tău</a>. Aici poți înscrie pe altcineva.</p>;
  return member ? <p className={styles.choice}>Ești conectat. Înscrierea apare în <a href="/cont">contul tău</a>.</p>
    : <div className={styles.choice}>
      <label><input ref={bifa} type="checkbox" name="account" value="create" defaultChecked={bifat} onChange={(e) => scrie('account', e.target.checked ? 'create' : 'guest')} /> Creează-mi și un cont: îmi văd evenimentele și pot cere acces în grup. (opțional)</label>
    </div>;
}

const CHEIE_SESIUNE = 'runlift-member';

/** Aici datele contului intră și când există deja un loc, ca până acum. */
function EmailCodeChoice({ reg: { ciorna, scrie, contEmail, citireNoua, urmeazaContul } }: ChoiceProps) {
  const ales = ciorna.account ?? 'create';
  const cuCont = useCampNecontrolat('checked', ales === 'create');
  const faraCont = useCampNecontrolat('checked', ales === 'guest');
  useEffect(() => {
    // Doar ultima aflare a sesiunii contează: între timp altă filă poate schimba omul conectat.
    let rand = 0;
    let montat = true;
    async function start() {
      const alMeu = ++rand;
      let id: string | null = null;
      if (localStorage.getItem(CHEIE_SESIUNE)) {
        const { memberAuth } = await import('../../../shared/lib/member');
        const { data: {session}, error } = await memberAuth().getSession();
        // O sesiune care nu se poate reînnoi acum (fără rețea) nu e o deconectare.
        if (error && localStorage.getItem(CHEIE_SESIUNE)) return;
        id = session?.user.id ?? null;
      }
      if (alMeu !== rand) return;
      urmeazaContul(id);
      if (!id) return;
      const raspunde = citireNoua();
      const member = await readMember(id).catch(() => undefined);
      // O citire pornită între timp poate pica, deci ordinea o judecă ciorna, nu `rand`.
      if (montat && member) raspunde({ id, areLoc:false, date:dinCont(member) });
    }
    const citeste = () => void start().catch(() => {});
    const dinAltaFila = (e: StorageEvent) => { if (!e.key || e.key === CHEIE_SESIUNE) citeste(); };
    window.addEventListener('storage', dinAltaFila);
    citeste();
    return () => { rand++; montat = false; window.removeEventListener('storage', dinAltaFila); };
  },[citireNoua,urmeazaContul]);
  return contEmail ? <p className={styles.choice}>Înscrierile cu {contEmail} apar în <a href="/cont">contul tău</a>.</p>
    : <fieldset className={styles.choice}>
      <legend>Cont Run + Lift</legend>
      <label><input ref={cuCont} type="radio" name="account" value="create" defaultChecked={ales === 'create'} onChange={() => scrie('account', 'create')} /> Creează cont sau conectează-mă printr-un cod pe email</label>
      <label><input ref={faraCont} type="radio" name="account" value="guest" defaultChecked={ales === 'guest'} onChange={() => scrie('account', 'guest')} /> Continuă fără conectare</label>
    </fieldset>;
}

export const AccountLink = () => <a className={styles.account} href="/cont">Vezi contul și înscrierile →</a>;

export function AccountActivation({activation}: {activation:NonNullable<ReturnType<typeof useRegistration>['activation']>}) {
  const [sent,setSent] = useState<boolean>();
  const [status,setStatus] = useState<'code'|'saving'|'saved'|'error'>('code');
  useEffect(() => { void activation.sent.then(setSent); },[activation]);
  async function finish(id:string) {
    setStatus('saving');
    const {memberRequest} = await import('../../../shared/lib/member');
    const member = await memberRequest(id,'read');
    if (!member.first_name && !member.last_name && member.email?.toLowerCase() === activation.email.toLowerCase()) {
      await memberRequest(id,'profile',{first_name:activation.first,last_name:activation.last});
    }
    setStatus('saved');
  }
  if (status === 'saving') return <p role="status">Se pregătește profilul…</p>;
  if (status !== 'code') return <>
    {googleMembers && status === 'saved' && <p role="status">Contul tău e gata. Data viitoare intri cu emailul și parola.</p>}
    {status === 'error' && <p role="alert">Email confirmat. Verifică datele profilului în cont.</p>}
    <AccountLink />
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
