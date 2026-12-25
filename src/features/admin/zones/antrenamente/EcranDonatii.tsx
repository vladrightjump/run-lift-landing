import { useCallback, useState } from 'react';
import { deliveryLabel, donorLabel, donorStatus, localDate, monthName, registerInfo,
  type Change, type Donor, type Register } from '../../../../../bot/src/lib/donations';
import { rpcStrict } from '../../../../shared/lib/rpc';
import { Dialog } from '../../../../shared/ui/Dialog';
import { useSesiuneAdmin } from '../../data/adminSession';
import { useAdminMutation } from '../../data/useAdminMutation';
import { useAdminResource } from '../../data/useAdminResource';
import { Button } from '../../../../shared/ui/Button';
import admin from '../../components/AdminStyles.module.css';
import sharedSala from './SalaStyles.module.css';
import styles from './EcranDonatii.module.css';
import { CampTimp } from '../../../../shared/ui/CampTimp';

const request = (token: string, month: string | null, change = {}, signal?: AbortSignal) =>
  rpcStrict<Register>('admin_sala_donations', { p_token: token, p_month: month, p_change: change }, signal);

export function EcranDonatii() {
  const [month, setMonth] = useState<string | null>(null);
  const load = useCallback((token: string, signal: AbortSignal) => request(token, month, {}, signal), [month]);
  const { date, eroare, reincarca } = useAdminResource(load, undefined, { resetKey: month });
  if (!date) return eroare
    ? <p>Lista nu a putut fi încărcată. <Button compact variant="ghost" onClick={() => void reincarca()}>Reîncearcă</Button></p>
    : <p>Se încarcă donațiile…</p>;
  return <Month key={date.month} data={date} select={setMonth} refresh={reincarca} />;
}

type Edit = { data: Register; change: Change };
function Month({ data, select, refresh }: { data: Register; select: (month: string) => void; refresh: () => Promise<boolean> }) {
  const info = registerInfo(data);
  const [edit, setEdit] = useState<Edit | null>(null);
  const [filter, setFilter] = useState('Toți');
  const filters = { 'Toți': data.members, 'În așteptare': info.pending, 'Au donat': info.paid,
    'Exceptați': data.members.filter(m => m.excluded) };
  const open = (change: Change) => setEdit({ data, change });
  const remind = (members: Donor[]) => open({ action: 'remind', ids: members.map(m => m.id), date: info.future ? data.month : null });
  return <section className={styles.page}>
    <header className={styles.line}>
      <h2 className={sharedSala['admin-sala-titlu']}>Donații</h2>
      <div className={styles.actions}>
        <Button compact variant="ghost" disabled={!info.previous} onClick={() => info.previous && select(info.previous)}>‹ Anterior</Button>
        <strong>{monthName(data.month)}</strong>
        <Button compact variant="ghost" disabled={!info.next} onClick={() => info.next && select(info.next)}>Următor ›</Button>
      </div>
    </header>
    {info.future && <p>Poți pregăti lista și programa mesaje. Înregistrezi donații din {localDate(data.month)}.</p>}
    {!info.past && (!data.revision || data.newCount > 0) && <div className={styles.panel}>
      <h3>{data.revision ? 'Membri noi' : 'Pregătește luna'}</h3>
      <p>Poți adăuga {data.newCount} membri activi din grup, fără administratori. Poți marca excepții pentru această lună.</p>
      <Button compact onClick={() => open({ action: 'sync' })}>
        {data.revision ? 'Adaugă membri noi' : 'Pregătește lista'}
      </Button>
    </div>}
    {!data.revision && info.past && <p>Nu există o listă pentru această lună.</p>}
    {!!data.revision && <>
      <div className={styles.stats}>
        <div>Au donat<strong>{info.paid.length}</strong></div>
        <div>În așteptare<strong>{info.pending.length}</strong></div>
        <div>Fără mesaje private<strong>{info.unavailable}</strong></div>
      </div>
      {!info.past && <section className={styles.panel}>
        <h3>Reminder privat pe Telegram</h3>
        <p className={styles.message}>{data.message}</p>
        <div className={styles.actions}>
          <Button compact disabled={!info.recipients.length}
            onClick={() => remind(info.recipients)}>Verifică destinatarii ({info.recipients.length})</Button>
          {info.queued ? <Button compact variant="ghost" onClick={() => open({ action: 'cancel' })}>Anulează programările ({info.queued})</Button>
            : <Button compact variant="ghost" onClick={() => open({ action: 'message', message: data.message })}>Editează textul</Button>}
        </div>
        <small>Un singur reminder livrat de persoană pe lună. Membrii activează mesajele prin /start în privat.</small>
      </section>}
      <div className={styles.actions} role="group" aria-label="Filtrează membrii">
        {Object.keys(filters).map(label => <button key={label} type="button" className={sharedSala['admin-sala-filtru']}
          aria-pressed={filter === label} onClick={() => setFilter(label)}>{label}</button>)}
      </div>
      <ul className={styles.list}>
        {filters[filter as keyof typeof filters].map(m => <li className={styles.line} key={m.id}>
          <div><strong>{donorLabel(m)}</strong><small>{donorStatus(m)} · {deliveryLabel(m)}</small></div>
          <div className={styles.actions}>
            {!info.past && info.recipients.includes(m) && <Button compact variant="ghost" onClick={() => remind([m])}>Reminder</Button>}
            <Button compact variant="ghost" disabled={m.delivery === 'sending'} onClick={() =>
              open({ action: 'member', id: m.id, date: m.date, excluded: m.excluded })}>Editează</Button>
          </div>
        </li>)}
      </ul>
      {!filters[filter as keyof typeof filters].length && <p>Niciun membru în această listă.</p>}
    </>}
    {edit && <EditDialog {...edit} close={() => setEdit(null)} refresh={refresh} />}
  </section>;
}

function EditDialog({ data, change, close, refresh }: Edit & { close: () => void; refresh: () => Promise<boolean> }) {
  const { token, showToast, onAuthError } = useSesiuneAdmin();
  const [draft, setDraft] = useState(change);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const save = useAdminMutation(request);
  const info = registerInfo(data);
  const member = draft.action === 'member' ? data.members.find(m => m.id === draft.id) : null;
  const title = member ? donorLabel(member) : {
    sync: 'Pregătește lista', message: 'Editează textul', member: 'Donație',
    cancel: 'Anulează programările', remind: 'Confirmă reminderul privat',
  }[draft.action];
  async function confirm() {
    if (busy) return;
    setBusy(true);
    try {
      await save(token, data.month, { ...draft, revision: data.revision });
      const ok = await refresh();
      showToast(ok ? { kind: 'success', msg: 'Modificările au fost salvate.' }
        : { kind: 'error', msg: 'Salvat. Reîncarcă lista pentru a vedea modificările.' });
      close();
    } catch (e) {
      if (!onAuthError(e)) {
        setError(String(e).includes('invalid_schedule') ? 'Alege o zi pentru care ora 10:00 este în viitor.'
          : 'Nu am putut confirma modificarea. Închide dialogul și verifică lista actualizată.');
        void refresh();
      }
    } finally { setBusy(false); }
  }
  return <Dialog titlu={title} onInchide={() => { if (!busy) close(); }}>
    <form className={styles.form} onSubmit={e => { e.preventDefault(); void confirm(); }}>
      <strong>{monthName(data.month)}</strong>
      {draft.action === 'sync' && <p>Adaugi {data.newCount} membri activi. Înregistrările existente se păstrează. Nu pleacă mesaje.</p>}
      {draft.action === 'cancel' && <p>Oprești cele {info.queued} mesaje care încă așteaptă trimiterea?</p>}
      {draft.action === 'message' && <label>Mesaj privat
        <textarea required rows={5} maxLength={600} value={draft.message}
          onChange={e => setDraft({ ...draft, message: e.target.value })} />
      </label>}
      {draft.action === 'member' && <>
        <label>Stare
          <select value={draft.excluded ? 'skip' : draft.date !== null ? 'paid' : 'pending'} onChange={e => setDraft({
            ...draft, excluded: e.target.value === 'skip',
            date: e.target.value === 'paid' ? member?.date ?? (info.past ? info.lastDay : data.today) : null,
          })}>
            <option value="pending">În așteptare</option>
            {!info.future && <option value="paid">A donat</option>}
            <option value="skip">Exceptat luna aceasta</option>
          </select>
        </label>
        {draft.date !== null && !draft.excluded && <label>Data donației
          <CampTimp type="date" required min={data.month} max={info.past ? info.lastDay : data.today}
            value={draft.date} onChange={e => setDraft({ ...draft, date: e.target.value })} />
        </label>}
        {member?.delivery === 'queued' && <p>Salvarea anulează reminderul acestei persoane.</p>}
      </>}
      {draft.action === 'remind' && <>
        <p>{data.members.filter(m => draft.ids.includes(m.id)).map(donorLabel).join(', ')}</p>
        <p className={styles.message}>{data.message}</p>
        {!info.future && info.firstSchedule <= info.lastDay && <label>Trimitere
          <select value={draft.date === null ? 'now' : 'later'} onChange={e =>
            setDraft({ ...draft, date: e.target.value === 'now' ? null : info.firstSchedule })}>
            <option value="now">Acum</option><option value="later">Programată</option>
          </select>
        </label>}
        {draft.date !== null && <label>Data trimiterii la 10:00 (Chișinău)
          <CampTimp type="date" required min={info.firstSchedule} max={info.lastDay} value={draft.date}
            onChange={e => setDraft({ ...draft, date: e.target.value })} />
        </label>}
      </>}
      {error && <p role="alert">{error}</p>}
      <div className={admin['admin-confirm-actions']}>
        <Button compact variant="secondary" disabled={busy} onClick={close}>Înapoi</Button>
        <Button compact type="submit" disabled={busy || (draft.action === 'message' && !draft.message.trim())}>
          {draft.action === 'remind' ? (draft.date === null ? 'Trimite în privat' : 'Programează') : 'Confirmă'}
        </Button>
      </div>
    </form>
  </Dialog>;
}
