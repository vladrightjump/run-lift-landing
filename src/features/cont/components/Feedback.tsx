import { useRef, useState, type FormEvent } from 'react';
import { SIMTIRI, TEME_FEEDBACK } from '../../../shared/lib/feedback';
import type { Panou } from '../data/usePanou';
import kit from './Kit.module.css';
import formular from './Formular.module.css';
import styles from './Feedback.module.css';

/** Același formular ca `/feedback` din bot; răspunsul se salvează fără cont și fără nume. */
export function Feedback({ sursa }: { sursa: Panou }) {
  const [deschis, setDeschis] = useState(false);
  const [mesaj, setMesaj] = useState<{ text: string; ok: boolean }>();
  // Același id la reîncercare: un răspuns pierdut pe drum nu se numără de două ori.
  const id = useRef('');
  const ocupat = sursa.ocupat === 'dash_feedback';
  const deschide = () => { id.current = crypto.randomUUID(); setDeschis(true); setMesaj(undefined); };
  const trimite = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const date = new FormData(event.currentTarget);
    const topics = date.getAll('tema');
    if (!date.get('simtire') || !topics.length) { setMesaj({ ok: false, text: 'Alege cum te simți și cel puțin o temă.' }); return; }
    setMesaj(undefined);
    try {
      await sursa.trimite('dash_feedback', { id: id.current, feeling: Number(date.get('simtire')), topics, comment: String(date.get('comentariu')).trim() });
      setDeschis(false);
      setMesaj({ ok: true, text: 'Mulțumim! Organizatorii îl citesc fără numele tău.' });
    } catch { setMesaj({ ok: false, text: 'Feedbackul nu a fost trimis. Încearcă din nou.' }); }
  };
  return <section className={kit.sectiune}><h2>Feedback</h2>
    {deschis ? <form className={formular.form} onSubmit={(e) => void trimite(e)}>
      <fieldset className={styles.grup}><legend>Cum te simți în grup în ultima perioadă?</legend>
        {SIMTIRI.map((nume, i) => <label key={nume}><input type="radio" name="simtire" value={i + 1} />{nume}</label>)}</fieldset>
      <fieldset className={styles.grup}><legend>Ce ai vrea să facem mai des?</legend>
        {Object.entries(TEME_FEEDBACK).map(([cheie, nume]) => <label key={cheie}><input type="checkbox" name="tema" value={cheie} />{nume}</label>)}</fieldset>
      <label>Ce am putea schimba? (opțional)<textarea name="comentariu" rows={3} maxLength={600} /></label>
      <p>Se salvează fără numele tău. Nu scrie date personale.</p>
      <div className={formular.actiuni}>
        <button className={kit.principal} disabled={ocupat}>{ocupat ? 'Se trimite…' : 'Trimite'}</button>
        <button type="button" className={kit.buton} disabled={ocupat} onClick={() => { setDeschis(false); setMesaj(undefined); }}>Renunță</button>
      </div>
    </form> : <>
      <p>Spune-ne cum te simți în grup și ce ai vrea mai des. Răspunsul se salvează fără numele tău.</p>
      <button type="button" className={kit.buton} onClick={deschide}>Dă feedback</button>
    </>}
    {mesaj && <p role={mesaj.ok ? 'status' : 'alert'} className={mesaj.ok ? kit.reusit : kit.eroare}>{mesaj.text}</p>}
  </section>;
}
