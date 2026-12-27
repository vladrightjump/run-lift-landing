import { useState, type FormEvent } from 'react';
import { EFORTURI } from '../../../shared/lib/feedback';
import { ziScurta, ziuaSaptamanii } from '../../../shared/lib/formatare';
import type { TrainingFeedback, TrainingNote } from '../../../shared/lib/member';
import { MAX_RASPUNS } from '../../../shared/lib/obiective';
import { Button } from '../../../shared/ui/Button';
import { TextareaField } from '../../../shared/ui/Field';
import type { Panou } from '../data/usePanou';
import { Mesaj, type Raspuns } from './Mesaj';
import { RaspunsPrimit } from './RaspunsPrimit';
import kit from './Kit.module.css';
import styles from './DupaAntrenament.module.css';

const LA_VEDERE = 2;
const zi = (data: string) => `${ziuaSaptamanii(data)}, ${ziScurta(data)}`;

/** Aceeași întrebare ca în grup, cu nota pentru antrenor și răspunsurile primite. */
export function DupaAntrenament({ sursa, feedback: { open, notes }, acum }: { sursa: Panou; feedback: TrainingFeedback; acum: number }) {
  const [scrie, setScrie] = useState(false);
  const [mesaj, setMesaj] = useState<Raspuns>();
  const ocupat = sursa.ocupat === 'dash_training';
  if (!open && !notes.length) return null;
  const trimite = async (date: object, reusita: string) => {
    setMesaj(undefined);
    try {
      await sursa.trimite('dash_training', { session: open!.session, ...date });
      setMesaj({ ok: true, text: reusita });
      return true;
    } catch { setMesaj({ ok: false, text: 'Răspunsul nu a fost salvat. Încearcă din nou.' }); return false; }
  };
  const trimiteNota = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const note = String(new FormData(event.currentTarget).get('nota')).trim();
    if (note && await trimite({ note }, 'Am trimis nota. Răspunsul îl găsești aici.')) setScrie(false);
  };
  const lista = (randuri: TrainingNote[]) => <ul className={styles.note}>{randuri.map((n) => <li key={n.id}>
    <small>{zi(n.date)}</small><p>{n.text}</p>
    <RaspunsPrimit raspuns={n} acum={acum} />
  </li>)}</ul>;
  return <section className={kit.sectiune}><h2>După antrenament</h2>
    {open && <>
      <p id="dupa-intrebare">Cum a fost antrenamentul de {zi(open.date)}?</p>
      <div className={styles.efort} role="group" aria-labelledby="dupa-intrebare">
        {EFORTURI.map((nume, i) => <Button key={nume} compact size="small" variant="secondary" aria-pressed={open.effort === i + 1}
          disabled={ocupat} onClick={() => void trimite({ effort: i + 1 }, `Notat: ${nume}.`)}>{nume}</Button>)}
      </div>
      <p>Organizatorii văd răspunsul cu numele tău. Grupul nu îl vede.</p>
      {scrie ? <form className={kit.form} onSubmit={(e) => void trimiteNota(e)}>
        <TextareaField compact label="Scrie-i antrenorului" name="nota" rows={3} maxLength={MAX_RASPUNS} required autoFocus
          placeholder="Ce a mers, ce te-a durut, ce ai vrea altfel" />
        <div className={kit.actiuni}>
          <Button compact size="large" type="submit" disabled={ocupat}>{ocupat ? 'Se trimite…' : 'Trimite'}</Button>
          <Button compact variant="secondary" size="small" disabled={ocupat} onClick={() => setScrie(false)}>Renunță</Button>
        </div>
      </form> : <Button compact variant="link" onClick={() => { setScrie(true); setMesaj(undefined); }}>Scrie-i antrenorului</Button>}
    </>}
    <Mesaj mesaj={mesaj} />
    {notes.length > 0 && lista(notes.slice(0, LA_VEDERE))}
    {notes.length > LA_VEDERE && <details><summary>Note mai vechi ({notes.length - LA_VEDERE})</summary>{lista(notes.slice(LA_VEDERE))}</details>}
  </section>;
}
