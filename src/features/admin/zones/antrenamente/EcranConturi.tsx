import { useState } from 'react';
import type { Member } from '../../../../shared/lib/member';
import { rpc } from '../../../../shared/lib/rpc';
import { Dialog } from '../../../../shared/ui/Dialog';
import { useSesiuneAdmin } from '../../data/adminSession';
import { useAdminResource } from '../../data/useAdminResource';
import styles from './EcranConturi.module.css';

type Row = Member & {completed:number};
const actions = {
  approve:'Aprobă accesul în grup', decline:'Respinge cererea', revoke:'Retrage accesul în grup',
  enable:'Activează online', disable:'Dezactivează online',
};
type Action = keyof typeof actions;
const group = { approved:'În grup', pending:'Cerere în așteptare', declined:'Cerere respinsă', none:'Fără grup' };
const status = { registered:'înscris', waiting:'în așteptare', withdrawn:'retras' };
const load = (token:string, signal:AbortSignal) => rpc<Row[]>('admin_accounts',{p_token:token},signal);

export function EcranConturi() {
  const {token, showToast, onAuthError} = useSesiuneAdmin();
  const {date, eroare, reincarca} = useAdminResource(load);
  const [search,setSearch] = useState('');
  const [filter,setFilter] = useState('all');
  const [decision,setDecision] = useState<{row:Row; action:Action}>();
  const [busy,setBusy] = useState(false);

  async function confirm() {
    if (!decision || busy) return;
    setBusy(true);
    try {
      await rpc('admin_accounts',{p_token:token,p_user:decision.row.user_id,p_action:decision.action});
      const updated = await reincarca();
      showToast(updated ? {kind:'success',msg:'Acces actualizat.'}
        : {kind:'error',msg:'Acces salvat. Reîncarcă lista pentru a vedea modificarea.'});
    } catch (err) {
      if (!onAuthError(err)) {
        showToast({kind:'error',msg:'Modificarea nu a fost confirmată. Verifică lista și reîncearcă.'});
        void reincarca();
      }
    } finally { setDecision(undefined); setBusy(false); }
  }

  if (eroare) return <p role="alert">Conturile nu au putut fi încărcate. <button onClick={() => void reincarca()}>Reîncearcă</button></p>;
  if (!date) return <p role="status">Se încarcă lista…</p>;
  const visible = date.filter(row =>
    (filter === 'all' || filter === row.group_status || (filter === 'online' && row.online)) &&
    [row.first_name,row.last_name,row.email].join(' ').toLowerCase().includes(search.toLowerCase().trim()));
  const button = (row:Row, action:Action) =>
    <button onClick={() => setDecision({row,action})}>{actions[action]}</button>;
  return <div className={styles.list}>
    <div className={styles.controls}>
      <input type="search" placeholder="Caută după nume sau email" aria-label="Caută conturi" value={search} onChange={e=>setSearch(e.target.value)} />
      <select aria-label="Filtrează conturile" value={filter} onChange={e=>setFilter(e.target.value)}>
        <option value="all">Toate conturile ({date.length})</option>
        <option value="pending">Cereri ({date.filter(row=>row.group_status==='pending').length})</option>
        <option value="approved">În grup</option>
        <option value="online">Online activ</option>
      </select>
    </div>
    {!visible.length && <p>Niciun cont găsit.</p>}
    {visible.map(row => <article key={row.user_id}>
      <div>
        <h3>{row.first_name ? row.first_name+' '+row.last_name : 'Profil necompletat'}</h3>
        <p>{row.email}</p>
        <strong>{group[row.group_status]} · {row.online ? 'Online activ' : 'Fără acces online'}</strong>
        <details><summary>Profil și activitate</summary>
          <p>{row.goal || 'Niciun obiectiv completat.'}</p>
          <p>Antrenamente online finalizate · {row.completed}</p>
          {row.events.length === 0 && <p>Fără înscrieri la evenimente</p>}
          {row.events.map((event,i)=><p key={i}>Ediția {event.edition} · {status[event.status]}</p>)}
        </details>
      </div>
      <div className={styles.controls}>
        {button(row,row.group_status === 'approved' ? 'revoke' : 'approve')}
        {row.group_status === 'pending' && button(row,'decline')}
        {button(row,row.online ? 'disable' : 'enable')}
      </div>
    </article>)}
    {decision && <Dialog titlu={actions[decision.action]} onInchide={() => { if (!busy) setDecision(undefined); }}>
      <p className={styles.email}>{decision.row.first_name} {decision.row.last_name} · {decision.row.email}</p>
      <p>{['enable','disable'].includes(decision.action)
        ? 'Se schimbă accesul la programul online și la jurnal. Istoricul rămâne salvat.'
        : 'Decizia privește programul grupului de pe site. Apartenența la Telegram se gestionează separat.'}</p>
      <div className={styles.controls}>
        <button disabled={busy} onClick={()=>setDecision(undefined)}>Renunță</button>
        <button disabled={busy} onClick={()=>void confirm()}>Confirmă</button>
      </div>
    </Dialog>}
  </div>;
}
