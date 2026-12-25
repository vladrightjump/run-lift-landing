import { useState } from 'react';
import type { Member } from '../../../../shared/lib/member';
import { obiective } from '../../../../shared/lib/obiective';
import { rpc } from '../../../../shared/lib/rpc';
import { Dialog } from '../../../../shared/ui/Dialog';
import { useSesiuneAdmin } from '../../data/adminSession';
import { useAdminResource } from '../../data/useAdminResource';
import { Button } from '../../../../shared/ui/Button';
import { Card } from '../../../../shared/ui/Card';
import { InvitatiiAdmin } from './InvitatiiAdmin';
import styles from './EcranConturi.module.css';
import { Comutator } from '../../../../shared/ui/Comutator';

type Row = Member & {
  completed:number; is_admin:boolean; can_delegate:boolean; has_password:boolean;
  owner_google:boolean; may_pair:boolean;
  telegram_access?:boolean; telegram_name?:string|null; telegram_username?:string|null;
};
type Owner = {username:string; self:boolean; google:boolean};
const loadOwners = (token:string, signal:AbortSignal) => rpc<Owner[]>('admin_organizer',{
  p_token:token,p_user:null,p_action:'owners',p_password:null,p_email:null,
},signal);
const security = new Set(['grant_admin','revoke_admin','allow_google']);
/** Acțiuni care iau ceva cuiva: butonul de confirmare e marcat ca distructiv. */
const removals = new Set(['decline','revoke','disable','decline_online','disable_events','revoke_admin']);
const actions = {
  approve:'Aprobă accesul în grup', decline:'Respinge cererea', revoke:'Retrage accesul în grup',
  enable:'Activează programul online', disable:'Oprește programul online', decline_online:'Respinge cererea online',
  enable_events:'Activează evenimentele', disable_events:'Oprește evenimentele',
  grant_admin:'Acordă drepturi de administrator', revoke_admin:'Retrage drepturile de administrator',
  allow_google:'Permite Google pentru contul meu de organizator',
};
type Action = keyof typeof actions;
const explanations:Record<Action,string> = {
  approve:'Persoana devine membru al grupului și vede programul din parc pentru următoarele 14 zile. Primește un email. Grupul Telegram se gestionează separat.',
  revoke:'Se retrag apartenența la grup și programul din parc. Accesul rămâne oprit chiar dacă persoana e în grupul Telegram, până la o nouă aprobare. Online și evenimentele rămân neschimbate. Persoana primește un email.',
  decline:'Cererea de aderare la grup va fi respinsă. Persoana primește un email și poate cere din nou.',
  enable:'Se activează programul online și jurnalul personal. Persoana primește un email.',
  disable:'Se ascund programul online și jurnalul. Istoricul rămâne salvat. Persoana primește un email.',
  decline_online:'Cererea pentru programul online va fi respinsă. Persoana primește un email și poate cere din nou.',
  enable_events:'Persoana vede din nou înscrierile și se poate înscrie la ediția curentă. Primește un email.',
  disable_events:'Secțiunea de evenimente dispare din profil. Înscrierile rămân în panoul organizatorilor. Persoana primește un email.',
  grant_admin:'Acest utilizator va putea gestiona evenimente, membri, donații și botul. Va intra în panou cu emailul și parola de sportiv sau cu Google, dacă profilul lui folosește Google. Nu poate numi alți administratori.',
  revoke_admin:'Toate sesiunile de administrare ale acestei persoane se închid imediat. Profilul de sportiv rămâne activ.',
  allow_google:'Confirmă numai dacă aceasta este adresa ta Google. Apoi ieși din panou și alege Google la autentificare pentru a finaliza asocierea.',
};
const group = { approved:'În grup', pending:'Cerere grup', declined:'Grup respins', none:'Fără grup' };
const onlineState = (row:Row) => row.online ? 'Online' : row.online_request === 'pending' ? 'Cerere online'
  : row.online_request === 'declined' ? 'Online respins' : 'Fără online';
const pending = (row:Row) => row.group_status === 'pending' || row.online_request === 'pending';
const nume = (row:Row) => [row.first_name,row.last_name].filter(Boolean).join(' ') || row.telegram_name || '';
const username = (row:Row) => row.telegram_username ? '@'+row.telegram_username : '';
/** Fără email, contul se recunoaște după Telegram. */
const contact = (row:Row) => row.email ?? ['Fără email',username(row) || 'intră din Telegram'].join(' · ');
const explanation = ({action,row}:{action:Action;row:Row}) => row.email ? explanations[action]
  : explanations[action].replace('un email','un mesaj în Telegram');
const status = { registered:'înscris', waiting:'în așteptare', withdrawn:'retras' };
const load = (token:string, signal:AbortSignal) => rpc<Row[]>('admin_accounts',{p_token:token},signal);

export function EcranConturi() {
  const {token, showToast, onAuthError} = useSesiuneAdmin();
  const {date, eroare, reincarca} = useAdminResource(load);
  const {date:owners} = useAdminResource(loadOwners, null, {enabled:!!date?.[0]?.can_delegate});
  const [problem,setProblem] = useState('');
  const [search,setSearch] = useState('');
  const [filter,setFilter] = useState('all');
  const [decision,setDecision] = useState<{row:Row; action:Action}>();
  const [busy,setBusy] = useState(false);

  async function confirm(password:string) {
    if (!decision || busy) return;
    setBusy(true);
    try {
      const {action,row} = decision;
      if (security.has(action)) {
        const result = await rpc<{saved?:boolean;error?:string}>('admin_organizer',{
          p_token:token,p_user:row.user_id,p_action:action,p_password:password,p_email:row.email,
        });
        if (result?.error === 'password') {
          setProblem('Verifică parola de organizator și încearcă din nou.');
          return;
        }
        if (!result?.saved) throw new Error('access_not_saved');
      } else await rpc('admin_accounts',{p_token:token,p_user:row.user_id,p_action:action});
      setDecision(undefined);
      const updated = await reincarca();
      showToast(updated ? {kind:'success',msg:'Acces actualizat.'}
        : {kind:'error',msg:'Acces salvat. Reîncarcă lista pentru a vedea modificarea.'});
    } catch (err) {
      if (!onAuthError(err)) {
        showToast({kind:'error',msg:'Modificarea nu a fost confirmată. Verifică lista și reîncearcă.'});
        void reincarca();
      }
      setDecision(undefined);
    } finally { setBusy(false); }
  }

  if (eroare) return <p role="alert">Conturile nu au putut fi încărcate. <Button compact variant="ghost" onClick={() => void reincarca()}>Reîncearcă</Button></p>;
  if (!date) return <p role="status">Se încarcă lista…</p>;
  const matches = (row:Row, key:string) => key === 'all' || (key === 'pending' && pending(row))
    || (key === 'approved' && row.group_status === 'approved') || (key === 'online' && row.online)
    || (key === 'no_events' && row.events_access === false) || (key === 'admin' && (row.is_admin || row.owner_google))
    || (key === 'basic' && !row.online && row.group_status !== 'approved' && !row.is_admin && !row.owner_google);
  const count = (key:string) => date.filter(row => matches(row,key)).length;
  const query = search.toLowerCase().trim();
  // Cererile în așteptare sînt singurele care cer o decizie: le aducem primele, restul păstrează ordinea serverului.
  const visible = date.filter(row => matches(row,filter) &&
    [nume(row),row.telegram_name,username(row),row.email].join(' ').toLowerCase().includes(query))
    .sort((a,b) => Number(pending(b)) - Number(pending(a)));
  const ask = (row:Row, action:Action) => { setProblem(''); setDecision({row,action}); };
  const toggle = (row:Row,label:string,on:boolean,enable:Action,disable:Action) => {
    const action = on ? disable : enable;
    // Numele accesibil rămâne eticheta vizibilă; starea o spune aria-pressed, iar acțiunea apare în dialog.
    return <Comutator pornit={on} title={actions[action]} className={styles.toggle} onClick={()=>ask(row,action)}>{label}</Comutator>;
  };
  return <div className={styles.list}>
    {owners?.length ? <div className={styles.owners}>
      <strong>Administratori principali</strong>
      {owners.map(o=><span key={o.username}>{o.username}{o.self ? ' (tu)' : ''} · {o.google ? 'Google și parolă' : 'Parolă'}</span>)}
    </div> : null}
    {date[0]?.can_delegate && <InvitatiiAdmin />}
    <p>Fiecare cont are trei căi: evenimente (active implicit), grupul din parc și programul online. Cine e în grupul Telegram și și-a conectat contul are deja acces la grup. La fiecare decizie, persoana primește un email sau, fără email, un mesaj în Telegram.</p>
    <div className={styles.controls}>
      <input type="search" placeholder="Caută după nume, email sau Telegram" aria-label="Caută conturi" value={search} onChange={e=>setSearch(e.target.value)} />
      <select aria-label="Filtrează conturile" value={filter} onChange={e=>setFilter(e.target.value)}>
        <option value="all">Toate conturile ({date.length})</option>
        <option value="pending">Cereri ({count('pending')})</option>
        <option value="approved">În grup ({count('approved')})</option>
        <option value="online">Online activ ({count('online')})</option>
        <option value="no_events">Evenimente oprite ({count('no_events')})</option>
        <option value="basic">Doar evenimente ({count('basic')})</option>
        <option value="admin">Administratori ({count('admin')})</option>
      </select>
    </div>
    {!visible.length && <p className={styles.empty}>Niciun cont găsit.{(query || filter !== 'all') &&
      <> <button type="button" className={styles.textButton} onClick={()=>{ setSearch(''); setFilter('all'); }}>Arată toate conturile</button></>}</p>}
    {visible.map(row => <Card as="article" key={row.user_id} data-pending={pending(row)}>
      {row.group_status === 'pending' && <div className={styles.request}>
        <p><strong>Cere acces în grup.</strong>{row.goal ? ' Obiective: '+obiective(row.goal).join(' · ') : ''}</p>
        <div>
          <Button compact onClick={()=>ask(row,'approve')}>{actions.approve}</Button>
          <button type="button" className={styles.textButton} onClick={()=>ask(row,'decline')}>{actions.decline}</button>
        </div>
      </div>}
      {row.online_request === 'pending' && !row.online && <div className={styles.request}>
        <p><strong>Cere programul online.</strong>{row.goal && row.group_status !== 'pending' ? ' Obiective: '+obiective(row.goal).join(' · ') : ''}</p>
        <div>
          <Button compact onClick={()=>ask(row,'enable')}>{actions.enable}</Button>
          <button type="button" className={styles.textButton} onClick={()=>ask(row,'decline_online')}>{actions.decline_online}</button>
        </div>
      </div>}
      <div className={styles.info}>
        <h3>{nume(row) || <span className={styles.unnamed}>Profil necompletat</span>}</h3>
        <p>{contact(row)}</p>
        <p className={styles.summary} data-status={pending(row) ? 'pending' : row.group_status}>
          {row.events_access === false ? 'Evenimente oprite' : 'Evenimente'} · {group[row.group_status]}{row.telegram_access && ' prin Telegram'} · {onlineState(row)}</p>
        <details><summary>Profil și activitate</summary>
          {row.goal ? <ul aria-label="Obiective">{obiective(row.goal).map((o,i)=><li key={i}>{o}</li>)}</ul> : <p>Niciun obiectiv completat.</p>}
          <p>Antrenamente online finalizate · {row.completed}</p>
          {row.may_pair && row.can_delegate && !row.is_admin && !row.owner_google &&
            <button className={styles.textButton} onClick={()=>ask(row,'allow_google')}>{actions.allow_google}</button>}
          {row.events.map((event,i)=><p key={i}>Ediția {event.edition} · {status[event.status]}</p>)}
        </details>
      </div>
      <div className={styles.access}>
      <div className={styles.rights} role="group" aria-label={'Drepturi pentru '+(row.email ?? nume(row))}>
        {toggle(row,'Evenimente',row.events_access !== false,'enable_events','disable_events')}
        {toggle(row,'Grup',row.group_status==='approved','approve','revoke')}
        {toggle(row,'Online',row.online,'enable','disable')}
      </div>
      <div className={styles.admin}>
        {row.owner_google ? <strong>Administrator principal</strong>
          : row.can_delegate && (row.has_password || row.is_admin) ? toggle(row,'Administrator',row.is_admin,'grant_admin','revoke_admin')
          : row.is_admin ? <strong>Administrator</strong> : row.can_delegate ?
            <small>{row.email ? 'Fără parolă de sportiv. Pentru administrare, folosește „Invită un administrator”.'
              : 'Administrarea necesită un cont cu email și parolă.'}</small> : null}
      </div>
      </div>
    </Card>)}
    {decision && <Dialog titlu={actions[decision.action]} onInchide={() => { if (!busy) setDecision(undefined); }}>
      <p className={styles.email}>{nume(decision.row)} · {contact(decision.row)}</p>
      <p>{explanation(decision)}</p>
      <form onSubmit={e=>{
        e.preventDefault();
        void confirm(String(new FormData(e.currentTarget).get('password') ?? ''));
      }}>
        {security.has(decision.action) && <label className={styles.proof}>Parola ta de organizator
          <input type="password" name="password" autoComplete="current-password" required disabled={busy} />
        </label>}
        {problem && <p role="alert">{problem}</p>}
        <div className={styles.controls}>
          <Button compact variant="secondary" disabled={busy} onClick={()=>setDecision(undefined)}>Renunță</Button>
          <Button compact type="submit" variant={removals.has(decision.action) ? 'danger' : 'primary'} disabled={busy}>
            {busy ? 'Se salvează…' : 'Confirmă'}</Button>
        </div>
      </form>
    </Dialog>}
  </div>;
}
