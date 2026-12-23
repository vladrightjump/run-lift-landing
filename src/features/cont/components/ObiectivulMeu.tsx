import { useState, type FormEvent } from 'react';
import { memberRequest, type Portal } from '../../../shared/lib/member';
import kit from './Kit.module.css';
import formular from './Formular.module.css';
import styles from './ObiectivulMeu.module.css';

/** Obiectivul scris cu vorbele omului. Cel pe luni, în cifre, stă în „Progres”. */
export function ObiectivulMeu({ member, update, editeaza }: {
  member: Portal; update: (value: Portal) => void; editeaza: () => void;
}) {
  const [deschis, setDeschis] = useState(false);
  const [ocupat, setOcupat] = useState(false);
  const [mesaj, setMesaj] = useState<{ text: string; ok: boolean }>();
  // Serverul salvează profilul întreg și cere numele complet.
  const areNume = !!member.first_name && !!member.last_name;
  const salveaza = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const goal = String(new FormData(event.currentTarget).get('goal')).trim();
    setOcupat(true);
    setMesaj(undefined);
    try {
      update(await memberRequest(member.user_id, 'profile', { first_name: member.first_name, last_name: member.last_name, goal }));
      setDeschis(false);
      setMesaj({ ok: true, text: 'Obiectiv salvat.' });
    } catch { setMesaj({ ok: false, text: 'Obiectivul nu a fost salvat. Încearcă din nou.' }); }
    finally { setOcupat(false); }
  };
  return <section className={kit.sectiune}><h2>Obiectivul meu</h2>
    {deschis ? <form className={formular.form} onSubmit={(e) => void salveaza(e)}>
      <label>La ce lucrezi acum?<textarea name="goal" rows={3} defaultValue={member.goal} maxLength={400} placeholder="Primii 5 km fără pauză" autoFocus /></label>
      <p>Îl văd și organizatorii, ca să te poată ajuta.</p>
      <div className={formular.actiuni}>
        <button className={kit.principal} disabled={ocupat}>{ocupat ? 'Se salvează…' : 'Salvează'}</button>
        <button type="button" className={kit.buton} disabled={ocupat} onClick={() => { setDeschis(false); setMesaj(undefined); }}>Renunță</button>
      </div>
    </form> : <>
      <p className={member.goal ? styles.obiectiv : undefined}>{member.goal || 'Scrie la ce lucrezi. Organizatorii îl văd și te pot ajuta.'}</p>
      <button type="button" className={kit.buton} onClick={() => { if (areNume) { setDeschis(true); setMesaj(undefined); } else editeaza(); }}>
        {member.goal ? 'Schimbă obiectivul' : 'Scrie obiectivul'}</button>
    </>}
    {mesaj && <p role={mesaj.ok ? 'status' : 'alert'} className={mesaj.ok ? kit.reusit : kit.eroare}>{mesaj.text}</p>}
  </section>;
}
