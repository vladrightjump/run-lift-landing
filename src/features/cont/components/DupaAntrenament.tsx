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
const REFUZURI = {
  training_closed: 'Pentru antrenamentul acesta nu se mai poate răspunde: au trecut două zile.',
  training_too_many: 'Ai trimis deja cinci note la antrenamentul acesta. Pentru mai mult, vorbește direct cu un organizator.',
};
const zi = (data: string) => `${ziuaSaptamanii(data)}, ${ziScurta(data)}`;

/** Aceeași întrebare ca în mesajul privat al botului, cu nota pentru antrenor și răspunsurile primite. */
export function DupaAntrenament({ sursa, feedback: { open, notes }, acum }: { sursa: Panou; feedback: TrainingFeedback; acum: number }) {
  // Antrenamentul pentru care s-a deschis formularul: cel din panou se poate schimba cât scrie omul.
  const [scrie, setScrie] = useState<{ session: string; date: string }>();
  const [mesaj, setMesaj] = useState<Raspuns>();
  const ocupat = sursa.ocupat === 'dash_training';
  if (!open && !scrie && !notes.length) return null;
  const trimite = async (session: string, date: object, reusita: string) => {
    setMesaj(undefined);
    try {
      await sursa.trimite('dash_training', { session, ...date });
      setMesaj({ ok: true, text: reusita });
      return true;
    } catch (e) {
      setMesaj({ ok: false, text: Object.entries(REFUZURI).find(([cod]) => String(e).includes(cod))?.[1] ?? 'Răspunsul nu a fost salvat. Încearcă din nou.' });
      return false;
    }
  };
  const deschide = (antrenament?: typeof scrie) => { setScrie(antrenament); setMesaj(undefined); };
  const trimiteNota = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const note = String(new FormData(event.currentTarget).get('nota')).trim();
    if (scrie && note && await trimite(scrie.session, { note }, 'Am trimis nota. Răspunsul îl găsești aici.')) setScrie(undefined);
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
          disabled={ocupat} onClick={() => void trimite(open.session, { effort: i + 1 }, `Notat: ${nume}.`)}>{nume}</Button>)}
      </div>
      <p>Organizatorii văd răspunsul cu numele tău. Grupul nu îl vede.</p>
      {!scrie && <Button compact variant="link" onClick={() => deschide(open)}>Scrie-i antrenorului</Button>}
    </>}
    {scrie && <form className={kit.form} onSubmit={(e) => void trimiteNota(e)}>
      <TextareaField compact label="Scrie-i antrenorului" name="nota" rows={3} maxLength={MAX_RASPUNS} required autoFocus
        hint={`Despre antrenamentul de ${zi(scrie.date)}.`} placeholder="Ce a mers, ce te-a durut, ce ai vrea altfel" />
      <div className={kit.actiuni}>
        <Button compact size="large" type="submit" disabled={ocupat}>{ocupat ? 'Se trimite…' : 'Trimite'}</Button>
        <Button compact variant="secondary" size="small" disabled={ocupat} onClick={() => deschide()}>Renunță</Button>
      </div>
    </form>}
    <Mesaj mesaj={mesaj} />
    {notes.length > 0 && lista(notes.slice(0, LA_VEDERE))}
    {notes.length > LA_VEDERE && <details><summary>Note mai vechi ({notes.length - LA_VEDERE})</summary>{lista(notes.slice(LA_VEDERE))}</details>}
  </section>;
}
