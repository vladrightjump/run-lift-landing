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
  const canApply = member.group_status === 'none' || member.group_status === 'declined';
  const [editing, setEditing] = useState(!member.first_name || (join && canApply));
  const [applying, setApplying] = useState(join && canApply);
  const completed = member.history.filter(row => row.done).length;
  const events = member.events_access !== false && member.event_visible ? member.events : undefined;
  const current = events?.filter(e => e.current !== false) ?? [];
  const past = events?.filter(e => e.current === false) ?? [];
  const onlineRequest = member.online_request ?? 'none';
  // Programul se arată după drept, nu doar după aprobare: un program dat înainte de
  // unirea grupului rămâne vizibil până la decizia pe cerere, ca și înainte de migrare.
  const schedule = (member.group_status === 'approved' || member.schedule_access) && <>
    <p>Programul următoarelor 14 zile</p>
    {!member.schedule.length && <p>Nu sunt programate antrenamente.</p>}
    {member.schedule.map(s => <div className={styles.row} key={s.session_date + s.starts_at}>
      <strong>{date(s.session_date)} · {s.starts_at.slice(0,5)}</strong> {s.location}
    </div>)}
  </>;
  const open = (apply: boolean) => { setEditing(true); setApplying(apply); setMessage(undefined); };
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
      setApplying(false);
    } catch { setMessage({ok:false, text:'Verifică numele și încearcă din nou. Modificările nu au fost confirmate.'}); }
    finally { setBusy(false); }
  }
  async function requestOnline() {
    if (!member.first_name) { open(false); setMessage({ok:false, text:'Completează numele, apoi cere accesul online.'}); return; }
    setBusy(true);
    setMessage(undefined);
    try {
      update(await memberRequest(member.user_id, 'request_online'));
      setMessage({ok:true, text:'Cererea pentru programul online a fost trimisă organizatorilor.'});
    } catch { setMessage({ok:false, text:'Cererea nu a fost confirmată. Încearcă din nou.'}); }
    finally { setBusy(false); }
  }
  return <main className={styles.dashboard} data-editing={editing}>
    <div className={styles.intro}>
      <div><p className={styles.kicker}>Contul meu</p>
        <h1>{member.first_name ? <>Salut, <span>{member.first_name}!</span></> : 'Bine ai venit!'}</h1>
        <p>{member.email}</p>
      </div>
      {!editing && <button onClick={() => open(false)}>Editează profilul</button>}
    </div>
    {editing && <form className={styles.edit} onSubmit={submit} id="profil">
      <h2>{applying && canApply ? 'Cerere de înscriere în grup' : 'Datele mele'}</h2>
      <div className={styles.fields}>
        <label>Prenume<input name="first_name" defaultValue={member.first_name} autoComplete="given-name" required maxLength={80} /></label>
        <label>Nume<input name="last_name" defaultValue={member.last_name} autoComplete="family-name" required maxLength={80} /></label>
      </div>
      <label>Obiectiv de antrenament (opțional)<textarea rows={2} name="goal" defaultValue={member.goal} maxLength={400} /></label>
      <p>Organizatorii pot vedea datele profilului tău. Notele personale din jurnal rămân private.</p>
      <div className={styles.actions}>
        {/* Acțiunea principală stă prima și în DOM, nu doar vizual, ca ordinea tabului să urmeze ce se vede. */}
        {applying && canApply && <button type="submit" className={styles.primary} value="apply" disabled={busy}>Salvează și solicită acces în grup</button>}
        <button className={applying && canApply ? '' : styles.primary} disabled={busy}>{busy ? 'Se salvează…' : 'Salvează profilul'}</button>
        {member.first_name && <button type="button" onClick={() => { setEditing(false); setApplying(false); }} disabled={busy}>Renunță</button>}
      </div>
    </form>}
    {message && <p role={message.ok ? 'status' : 'alert'} className={message.ok ? styles.saved : styles.failed}>{message.text}</p>}
    {!editing && <div className={styles.grid}>
      {events && <section><h2>Evenimente</h2>
        {current.map(e => <div className={styles.row} key={'c' + e.edition + e.status}>
          <strong>Run + Lift · Ediția {e.edition}</strong><span className={styles.pill} data-tone={tone[e.status]}>{eventLabel[e.status]}</span>
        </div>)}
        {member.registration_open && !current.some(e => e.status !== 'withdrawn') &&
          <a href="/inscriere">Înscrie-te la eveniment →</a>}
        {!member.registration_open && !current.length && !past.length && <p>Înscrierile sunt închise.</p>}
        {past.length > 0 && <><h3>Ediții anterioare</h3>
          {past.map(e => <div className={styles.row} key={'p' + e.edition + e.status}>
            <span className={styles.past}>Run + Lift · Ediția {e.edition}</span><span className={styles.pill} data-tone="off">{eventLabel[e.status]}</span>
          </div>)}</>}
      </section>}
      <section className={events ? undefined : styles.wide}><h2>Grupul din parc</h2>
        {member.group_status === 'approved' ? <>
          <span className={styles.pill} data-tone="ok">Membru</span>
          {schedule}
        </> : member.group_status === 'pending' ? <>
          <span className={styles.pill} data-tone="wait">În verificare</span>
          <p>Organizatorii verifică cererea ta. Primești un email când decid.</p>
          {schedule}
        </> : <>
          {member.group_status === 'declined' && <span className={styles.pill} data-tone="off">Cerere neaprobată</span>}
          <p>{member.group_status === 'declined' ? 'Cererea ta nu a fost aprobată. Poți trimite una nouă.'
            : 'Antrenamente în parc cu grupul. După aprobare vezi programul următoarelor 14 zile.'}</p>
          <a href="#profil" onClick={event => { event.preventDefault(); open(true); }}>Solicită acces în grup →</a>
          {schedule}
        </>}
      </section>
      <section className={styles.wide}><h2>Antrenamente online</h2>
        {member.online ? <>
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
        </> : onlineRequest === 'pending' ? <>
          <span className={styles.pill} data-tone="wait">În verificare</span>
          <p>Organizatorii verifică cererea ta pentru programul online. Primești un email când decid.</p>
        </> : <>
          {onlineRequest === 'declined' && <span className={styles.pill} data-tone="off">Cerere neaprobată</span>}
          <p>{onlineRequest === 'declined' ? 'Cererea ta nu a fost aprobată. Poți cere din nou.'
            : 'Program HYROX personal, cu jurnal de antrenament. Accesul se acordă de organizatori.'}</p>
          <button type="button" onClick={() => void requestOnline()} disabled={busy}>
            {busy ? 'Se trimite…' : 'Solicită acces online'}</button>
        </>}
      </section>
    </div>}
  </main>;
}
