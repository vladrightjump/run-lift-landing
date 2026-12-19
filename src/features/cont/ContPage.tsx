import { useEffect, useState, type FormEvent } from 'react';
import { googleMembers } from '../../shared/lib/memberAccess';
import { signOutGoogle } from '../../shared/lib/googleMember';
import { memberAuth, memberRequest, useMember, type Portal } from '../../shared/lib/member';
import { MemberLogin } from '../../shared/ui/MemberLogin';
import { AccessLayout } from '../../shared/ui/AccessLayout';
import { EmailLogin } from '../../shared/ui/EmailLogin';
import styles from './ContPage.module.css';

const eventLabel = { registered: 'Înscris', waiting: 'Pe lista de așteptare', withdrawn: 'Retras' };
const tone = { registered: 'ok', waiting: 'wait', withdrawn: 'off' } as const;
const HISTORY_PREVIEW = 5;
const shortDate = new Intl.DateTimeFormat('ro-MD', { day:'numeric', month:'short', year:'numeric', timeZone:'Europe/Chisinau' });
const date = (iso: string) => shortDate.format(new Date(iso));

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
    <header className={styles.bar}>
      <a href="/" aria-label="Run + Lift, acasă">R<span>+</span>L</a>
      <button onClick={() => void logout()}>Deconectare</button>
    </header>
    {error && <p role="alert" className={styles.notice}>Deconectarea nu a reușit. Încearcă din nou.</p>}
    {member ? <Dashboard key={member.user_id} member={member} update={setMember} join={join} />
      : failed ? <main className={styles.state}><p role="alert">Contul nu a putut fi încărcat.</p><button onClick={reload}>Încearcă din nou</button></main>
      : <main className={styles.state} aria-busy="true"><p role="status">Se încarcă profilul…</p>
        <div className={styles.skeleton} aria-hidden="true"><span /><span /><span /></div></main>}
  </div>;
}

function Dashboard({ member, update, join }: { member: Portal; update: (value: Portal) => void; join: boolean }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{text:string; ok:boolean}>();
  const [allHistory, setAllHistory] = useState(false);
  const [editing, setEditing] = useState(!member.first_name || (join && ['declined','none'].includes(member.group_status)));
  const completed = member.history.filter(row => row.done).length;
  const canApply = join && (member.group_status === 'none' || member.group_status === 'declined');
  const showGroup = join || member.group_status === 'approved' || member.group_status === 'pending';
  const noAccess = !member.event_visible && !showGroup && !member.online && !member.schedule_access;
  const halves = [member.event_visible, showGroup, member.schedule_access].filter(Boolean).length;
  const lastHalf = halves % 2 ? (member.schedule_access ? 'schedule' : showGroup ? 'group' : 'events') : '';
  const span = (key:string) => lastHalf === key ? styles.wide : undefined;
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const action = (event.nativeEvent as SubmitEvent).submitter?.getAttribute('value') === 'apply' ? 'apply' : 'profile';
    setBusy(true);
    setMessage(undefined);
    try {
      update(await memberRequest(member.user_id, action, {goal:member.goal,...Object.fromEntries(form)}));
      setMessage({ok:true, text:action === 'apply' ? 'Cererea a fost trimisă organizatorilor.' : 'Profil salvat.'});
      setEditing(false);
    } catch { setMessage({ok:false, text:'Verifică numele și încearcă din nou. Modificările nu au fost confirmate.'}); }
    finally { setBusy(false); }
  }
  return <main className={styles.dashboard} data-editing={editing}>
    <div className={styles.intro}>
      <div><p className={styles.kicker}>Contul meu</p>
        <h1>{member.first_name ? <>Salut, <span>{member.first_name}!</span></> : 'Bine ai venit!'}</h1>
        <p>{member.email}</p>
      </div>
      {!editing && <button onClick={() => { setEditing(true); setMessage(undefined); }}>Editează profilul</button>}
    </div>
    {editing && <form className={styles.edit} onSubmit={submit} id="profil">
      <h2>{join && canApply ? 'Cerere de înscriere în grup' : 'Datele mele'}</h2>
      <div className={styles.fields}>
        <label>Prenume<input name="first_name" defaultValue={member.first_name} autoComplete="given-name" required maxLength={80} /></label>
        <label>Nume<input name="last_name" defaultValue={member.last_name} autoComplete="family-name" required maxLength={80} /></label>
      </div>
      {(showGroup || member.schedule_access || member.online || member.goal) && <label>Obiectiv de antrenament (opțional)<textarea rows={2} name="goal" defaultValue={member.goal} maxLength={400} /></label>}
      <p>Organizatorii pot vedea datele profilului tău. Notele personale din jurnal rămân private.</p>
      <div className={styles.actions}>
        {/* Acțiunea principală stă prima și în DOM, nu doar vizual, ca ordinea tabului să urmeze ce se vede. */}
        {canApply && join && <button type="submit" className={styles.primary} value="apply" disabled={busy}>Salvează și solicită acces în grup</button>}
        <button className={join && canApply ? '' : styles.primary} disabled={busy}>{busy ? 'Se salvează…' : 'Salvează profilul'}</button>
        {canApply && !join && <button type="submit" value="apply" disabled={busy}>Salvează și solicită acces în grup</button>}
        {member.first_name && <button type="button" onClick={() => setEditing(false)} disabled={busy}>Renunță</button>}
      </div>
    </form>}
    {message && <p role={message.ok ? 'status' : 'alert'} className={message.ok ? styles.saved : styles.failed}>{message.text}</p>}
    {!editing && <div className={styles.grid}>
      {noAccess && <section className={styles.wide}>
        <h2>Profilul meu</h2>
        <p>{member.first_name} {member.last_name}</p>
        <a href="/">Înapoi la site →</a>
      </section>}
      {member.event_visible && <section className={span('events')}><h2>Evenimente</h2>
        {member.events.length === 0 && <p>Nu ai înscrieri pe această adresă de email.</p>}
        {member.events.map((e,i) => <div className={styles.row} key={i}>
          <strong>Run + Lift · Ediția {e.edition}</strong><span className={styles.pill} data-tone={tone[e.status]}>{eventLabel[e.status]}</span>
        </div>)}
        {member.registration_open && !member.events.some(e => e.status !== 'withdrawn') &&
          <a href="/inscriere">Înscrie-te la eveniment →</a>}
        {!member.registration_open && member.events.length === 0 && <p>Înscrierile sunt închise.</p>}
      </section>}
      {showGroup && <section className={span('group')}><h2>Grupul din parc</h2>
        {member.group_status === 'approved' ? <><span className={styles.pill} data-tone="ok">Membru</span><p>Ești membru al grupului Run + Lift.</p></>
          : member.group_status === 'pending' ? <><span className={styles.pill} data-tone="wait">În verificare</span><p>Organizatorii verifică cererea ta.</p></>
          : <>
            {member.group_status === 'declined' && <p>Cererea ta nu a fost aprobată.</p>}
            <a href="#profil" onClick={event => { event.preventDefault(); setEditing(true); setMessage(undefined); }}>Completează cererea →</a>
          </>}
      </section>}
      {member.schedule_access && <section className={span('schedule')}><h2>Antrenamente în parc</h2>
        <p>Programul următoarelor 14 zile</p>
        {!member.schedule.length && <p>Nu sunt programate antrenamente.</p>}
        {member.schedule.map(s => <div className={styles.row} key={s.session_date + s.starts_at}>
          <strong>{date(s.session_date)} · {s.starts_at.slice(0,5)}</strong> {s.location}
        </div>)}
      </section>}
      {member.online && <section className={styles.wide}><h2>Antrenamente online</h2>
          <a className={styles.primary} href="/antrenamente-online">Deschide programul →</a>
          <h3>Progresul meu</h3>
          {!member.history.length ? <p>Salvează un antrenament în jurnal pentru a-l vedea aici.</p> : <>
            <p>Antrenamente finalizate · {completed} din {member.history.length}{member.history.length === 200 && ' (ultimele 200 de înregistrări)'}</p>
            {(allHistory ? member.history : member.history.slice(0, HISTORY_PREVIEW)).map((row,i) => <details key={i}>
              <summary><span>{date(row.logged_at)} · {row.title}</span>
                <span className={styles.pill} data-tone={row.done ? 'ok' : 'wait'}>{row.done ? 'Finalizat' : 'În lucru'}</span></summary>
              <p>{row.effort && 'Efort ' + row.effort + '/5 · '}{row.note || 'Fără observații'}</p>
            </details>)}
            {member.history.length > HISTORY_PREVIEW && <button type="button" className={styles.more} aria-expanded={allHistory}
              onClick={() => setAllHistory(!allHistory)}>
              {allHistory ? 'Arată mai puțin' : 'Arată tot istoricul (' + member.history.length + ')'}</button>}
          </>}
      </section>}
    </div>}
  </main>;
}
