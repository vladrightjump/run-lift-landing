import { useState } from 'react';
import { rpc } from '../../../../shared/lib/rpc';
import { Button } from '../../../../shared/ui/Button';
import { Dialog } from '../../../../shared/ui/Dialog';
import { Field, FormError, PasswordField } from '../../../../shared/ui/Field';
import { useSesiuneAdmin } from '../../data/adminSession';
import { useAdminResource } from '../../data/useAdminResource';
import styles from './EcranConturi.module.css';

type Invitatie = { email: string; expires_at: string };
type Raspuns = { saved?: boolean; error?: string };

const load = (token: string, signal: AbortSignal) => rpc<Invitatie[]>('admin_organizer', {
  p_token: token, p_user: null, p_action: 'invites', p_password: null, p_email: null,
}, signal);
const ziua = (data: string) => new Date(data).toLocaleDateString('ro-RO', { day: 'numeric', month: 'long', timeZone: 'Europe/Chisinau' });
const erori: Record<string, string> = {
  password: 'Verifică parola de organizator și încearcă din nou.',
  email: 'Scrie o adresă care se termină în @gmail.com.',
  already: 'Adresa aceasta are deja acces de administrator.',
};

/** Invitația unui administrator care intră cu Google. Doar pentru administratorii principali. */
export function InvitatiiAdmin() {
  const { token, showToast, onAuthError } = useSesiuneAdmin();
  const { date, reincarca } = useAdminResource(load);
  /** Adresa de anulat, sau `nou` pentru o invitație. */
  const [deschis, setDeschis] = useState<'nou' | Invitatie>();
  const [problema, setProblema] = useState('');
  const [busy, setBusy] = useState(false);
  const link = `${window.location.origin}/admin`;
  const anulare = deschis === 'nou' ? undefined : deschis;

  const deschide = (ce: 'nou' | Invitatie) => { setProblema(''); setDeschis(ce); };
  const copiaza = () => navigator.clipboard.writeText(link)
    .then(() => showToast({ kind: 'success', msg: 'Link copiat.' }))
    .catch(() => showToast({ kind: 'error', msg: `Nu am putut copia. Linkul e ${link}` }));

  async function trimite(email: string, password: string) {
    if (busy) return;
    setBusy(true);
    try {
      const raspuns = await rpc<Raspuns>('admin_organizer', {
        p_token: token, p_user: null, p_action: anulare ? 'cancel_invite' : 'invite_admin', p_password: password, p_email: email,
      });
      if (raspuns?.error) { setProblema(erori[raspuns.error] ?? erori.password); return; }
      if (!raspuns?.saved) throw new Error('invite_not_saved');
      setDeschis(undefined);
      showToast({ kind: 'success', msg: anulare ? 'Invitație anulată.' : 'Invitație salvată. Trimite linkul.' });
      void reincarca();
    } catch (err) {
      setDeschis(undefined);
      if (!onAuthError(err)) {
        showToast({ kind: 'error', msg: 'Modificarea nu a fost confirmată. Verifică lista și reîncearcă.' });
        void reincarca();
      }
    } finally { setBusy(false); }
  }

  if (!date) return null;
  return <div className={styles.invites}>
    {date.map(i => <div key={i.email} className={styles.invite}>
      <p><strong>{i.email}</strong> Invitație de administrator, valabilă până pe {ziua(i.expires_at)}. Persoana deschide {link} și alege Google.</p>
      <div>
        <Button compact variant="secondary" onClick={() => void copiaza()}>Copiază linkul</Button>
        <button type="button" className={styles.textButton} onClick={() => deschide(i)}>Anulează invitația</button>
      </div>
    </div>)}
    <Button compact variant="secondary" onClick={() => deschide('nou')}>Invită un administrator</Button>
    {deschis && <Dialog titlu={anulare ? 'Anulează invitația' : 'Invită un administrator'} onInchide={() => { if (!busy) setDeschis(undefined); }}>
      <p>{anulare ? `${anulare.email} nu va mai putea intra cu această invitație.`
        : 'Persoana intră în panou cu Google, numai cu adresa scrisă aici. Va putea gestiona evenimente, membri, donații și botul. Nu poate numi alți administratori.'}</p>
      <form className={styles.proof} onSubmit={e => {
        e.preventDefault();
        const valori = new FormData(e.currentTarget);
        void trimite(anulare?.email ?? String(valori.get('email') ?? '').trim().toLowerCase(), String(valori.get('password') ?? ''));
      }}>
        {!anulare && <Field compact label="Adresa Gmail a persoanei" type="email" name="email" autoComplete="off" autoCapitalize="none" required disabled={busy} />}
        <PasswordField id="parola-invitatie" label="Parola ta de organizator" name="password" autoComplete="current-password" required disabled={busy} />
        {problema && <FormError>{problema}</FormError>}
        <div className={styles.controls}>
          <Button compact variant="secondary" disabled={busy} onClick={() => setDeschis(undefined)}>Renunță</Button>
          <Button compact type="submit" variant={anulare ? 'danger' : 'primary'} disabled={busy}>
            {busy ? 'Se salvează…' : anulare ? 'Anulează invitația' : 'Invită'}</Button>
        </div>
      </form>
    </Dialog>}
  </div>;
}
