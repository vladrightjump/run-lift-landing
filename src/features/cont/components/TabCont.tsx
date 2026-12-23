import { useRef, useState, type FormEvent, type RefObject } from 'react';
import { googleMembers } from '../../../shared/lib/memberAccess';
import { memberRequest, newsBy, type Portal } from '../../../shared/lib/member';
import type { Panou } from '../data/usePanou';
import { AdaugaEmail } from './AdaugaEmail';
import { Mesaj, type Raspuns } from './Mesaj';
import { SetariTelegram } from './SetariTelegram';
import { Field } from '../../../shared/ui/Field';
import { Button } from '../../../shared/ui/Button';
import kit from './Kit.module.css';
import styles from './TabCont.module.css';

export function TabCont({ member, sursa, update, cere, setCere, prenume, logout }: {
  member: Portal; sursa: Panou; update: (value: Portal) => void; cere: boolean; setCere: (v: boolean) => void;
  prenume: RefObject<HTMLInputElement | null>; logout: () => void;
}) {
  const [ocupat, setOcupat] = useState(false);
  const sectiuneEmail = useRef<HTMLElement>(null);
  const [mesaj, setMesaj] = useState<Raspuns>();
  const [mesajOnline, setMesajOnline] = useState<Raspuns>();
  const poateCere = member.group_status === 'none' || member.group_status === 'declined';
  const cerere = cere && poateCere;
  const cerereOnline = member.online_request ?? 'none';

  async function salveaza(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const actiune = (event.nativeEvent as SubmitEvent).submitter?.getAttribute('value') === 'apply' ? 'apply' : 'profile';
    setOcupat(true);
    setMesaj(undefined);
    try {
      update(await memberRequest(member.user_id, actiune, Object.fromEntries(form)));
      setMesaj({ ok: true, text: actiune === 'apply' ? 'Cererea a fost trimisă organizatorilor.' : 'Profil salvat.' });
      setCere(false);
    } catch { setMesaj({ ok: false, text: 'Verifică numele și încearcă din nou. Modificările nu au fost confirmate.' }); }
    finally { setOcupat(false); }
  }
  async function cereOnline() {
    if (!member.first_name) { setMesajOnline({ ok: false, text: 'Completează numele, apoi cere accesul online.' }); prenume.current?.focus(); return; }
    setOcupat(true);
    setMesajOnline(undefined);
    try {
      update(await memberRequest(member.user_id, 'request_online'));
      setMesajOnline({ ok: true, text: 'Cererea pentru programul online a fost trimisă organizatorilor.' });
    } catch { setMesajOnline({ ok: false, text: 'Cererea nu a fost confirmată. Încearcă din nou.' }); }
    finally { setOcupat(false); }
  }

  return <div className={kit.grila}>
    <section className={kit.sectiune}><h2>{cerere ? 'Cerere de înscriere în grup' : 'Datele mele'}</h2>
      <p>{member.email ?? 'Fără email. Intri în cont din Telegram.'}</p>
      <form className={kit.form} onSubmit={(e) => void salveaza(e)}>
        <div className={kit.campuri}>
          <Field compact label="Prenume" ref={prenume} name="first_name" defaultValue={member.first_name} autoComplete="given-name" required maxLength={80} />
          <Field compact label="Nume" name="last_name" defaultValue={member.last_name} autoComplete="family-name" required maxLength={80} />
        </div>
        <p>Organizatorii pot vedea datele profilului tău și obiectivele din „Acum”. Notele din jurnal și recordurile rămân private.</p>
        <div className={kit.actiuni}>
          {/* Acțiunea principală stă prima și în DOM, nu doar vizual, ca ordinea tabului să urmeze ce se vede. */}
          {cerere && <Button compact size="large" type="submit" value="apply" disabled={ocupat}>Salvează și solicită acces în grup</Button>}
          <Button compact variant={cerere ? 'secondary' : 'primary'} size={cerere ? 'small' : 'large'} type="submit" disabled={ocupat}>{ocupat ? 'Se salvează…' : 'Salvează profilul'}</Button>
          {cerere && member.first_name && <Button compact variant="secondary" size="small" disabled={ocupat} onClick={() => setCere(false)}>Renunță</Button>}
        </div>
      </form>
      <Mesaj mesaj={mesaj} />
    </section>
    <div className={kit.coloana}>
      {googleMembers && !member.email && <AdaugaEmail member={member} update={update} sectiune={sectiuneEmail} />}
      <SetariTelegram sursa={sursa} faraEmail={!member.email} spreEmail={() => sectiuneEmail.current?.focus()} />
      <section className={kit.sectiune}><h2>Accesele mele</h2>
        <div className={kit.rand}><span>Grupul din parc</span>
          {member.group_status === 'approved' ? <span className={kit.pill} data-tone="ok">Activ</span>
            : member.group_status === 'pending' ? <span className={kit.pill} data-tone="wait">În verificare</span>
            : <Button compact variant="secondary" size="small" onClick={() => { setCere(true); prenume.current?.focus(); }}>Solicită acces în grup</Button>}
          {member.group_status === 'declined' && <small>Cererea ta nu a fost aprobată. Poți trimite una nouă.</small>}
        </div>
        <div className={kit.rand}><span>Antrenamente online</span>
          {member.online ? <span className={kit.pill} data-tone="ok">Activ</span>
            : cerereOnline === 'pending' ? <span className={kit.pill} data-tone="wait">În verificare</span>
            : <Button compact variant="secondary" size="small" onClick={() => void cereOnline()} disabled={ocupat}>{ocupat ? 'Se trimite…' : 'Solicită acces online'}</Button>}
          {!member.online && <small>{cerereOnline === 'pending' ? `Organizatorii verifică cererea ta pentru programul online. Primești ${newsBy(member)} când decid.`
            : cerereOnline === 'declined' ? 'Cererea ta nu a fost aprobată. Poți cere din nou.'
            : 'Program HYROX personal, cu jurnal de antrenament.'}</small>}
        </div>
        <Mesaj mesaj={mesajOnline} />
      </section>
      <Button compact variant="secondary" size="small" className={styles.iesire} onClick={logout}>Deconectare</Button>
    </div>
  </div>;
}
