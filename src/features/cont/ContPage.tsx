import { useEffect, useState } from 'react';
import { googleMembers } from '../../shared/lib/memberAccess';
import { signOutGoogle } from '../../shared/lib/googleMember';
import { memberAuth, useMember } from '../../shared/lib/member';
import { MemberLogin } from '../../shared/ui/MemberLogin';
import { AccessLayout } from '../../shared/ui/AccessLayout';
import { EmailLogin } from '../../shared/ui/EmailLogin';
import { PanouMembru } from './components/PanouMembru';
import styles from './ContPage.module.css';

export function ContPage() {
  const { signedOut, member, failed, reload, setMember } = useMember('read');
  const [error, setError] = useState(false);
  const join = new URLSearchParams(window.location.search).has('grup');
  useEffect(() => {
    const title = document.title;
    document.title = 'Contul meu · Run + Lift';
    return () => { document.title = title; };
  }, []);
  const logout = async () => {
    try {
      if (googleMembers) {
        await signOutGoogle();
        setError(false);
        return;
      }
      const result = await memberAuth().signOut({scope:'local'});
      if (result.error) throw result.error;
      setError(false);
    } catch { setError(true); }
  };
  if (signedOut) return <AccessLayout join={join}>
    {error && <p role="alert">Sesiunea locală s-a închis. Revocarea pe server nu a fost confirmată.</p>}
    {googleMembers ? <MemberLogin page join={join}/> : <><h1>{join ? 'Intră în grup':'Contul meu'}</h1><EmailLogin /></>}
  </AccessLayout>;
  return <div className={styles.root}>
    <header className={styles.bar}><a href="/" aria-label="Run + Lift, acasă">R<span>+</span>L</a></header>
    {error && <p role="alert" className={styles.notice}>Deconectarea nu a reușit. Încearcă din nou.</p>}
    {member ? <PanouMembru key={member.user_id} member={member} update={setMember} join={join} logout={() => void logout()} />
      : failed ? <main className={styles.state}><p role="alert">Contul nu a putut fi încărcat.</p>
          <button type="button" onClick={reload}>Încearcă din nou</button>
          <button type="button" onClick={() => void logout()}>Deconectare</button></main>
      : <main className={styles.state} aria-busy="true"><p role="status">Se încarcă profilul…</p>
        <div className={styles.skeleton} aria-hidden="true"><span /><span /><span /></div></main>}
  </div>;
}
