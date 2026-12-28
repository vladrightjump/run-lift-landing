import { useState } from 'react';
import { EFORTURI } from '../../../shared/lib/feedback';
import { ziScurta, ziuaSaptamanii } from '../../../shared/lib/formatare';
import type { TrainingFeedback } from '../../../shared/lib/member';
import { Button } from '../../../shared/ui/Button';
import type { Panou } from '../data/usePanou';
import { FormularMesaj, type Despre } from './FormularMesaj';
import { Mesaj, type Raspuns } from './Mesaj';
import kit from './Kit.module.css';
import styles from './DupaAntrenament.module.css';

/** Aceeași întrebare ca în mesajul privat al botului. Nota pentru antrenor intră în conversația din „Mesaje”. */
export function DupaAntrenament({ sursa, feedback: { open } }: { sursa: Panou; feedback: TrainingFeedback }) {
  // Antrenamentul pentru care s-a deschis formularul: cel din panou se poate schimba cât scrie omul.
  const [scrie, setScrie] = useState<Despre>();
  const [mesaj, setMesaj] = useState<Raspuns>();
  const ocupat = sursa.ocupat === 'dash_training';
  if (!open && !scrie) return null;
  const noteaza = async (session: string, effort: number) => {
    setMesaj(undefined);
    try {
      await sursa.trimite('dash_training', { session, effort });
      setMesaj({ ok: true, text: `Notat: ${EFORTURI[effort - 1]}.` });
    } catch (e) {
      setMesaj({ ok: false, text: String(e).includes('training_closed') ? 'Pentru antrenamentul acesta nu se mai poate răspunde: au trecut două zile.'
        : 'Răspunsul nu a fost salvat. Încearcă din nou.' });
    }
  };
  const deschide = (antrenament?: Despre) => { setScrie(antrenament); setMesaj(undefined); };
  return <section className={kit.sectiune}><h2>După antrenament</h2>
    {open && <>
      <p id="dupa-intrebare">Cum a fost antrenamentul de {ziuaSaptamanii(open.date)}, {ziScurta(open.date)}?</p>
      <div className={styles.efort} role="group" aria-labelledby="dupa-intrebare">
        {EFORTURI.map((nume, i) => <Button key={nume} compact size="small" variant="secondary" aria-pressed={open.effort === i + 1}
          disabled={ocupat} onClick={() => void noteaza(open.session, i + 1)}>{nume}</Button>)}
      </div>
      <p>Organizatorii văd răspunsul cu numele tău. Grupul nu îl vede.</p>
      {!scrie && <Button compact variant="link" onClick={() => deschide(open)}>Scrie-i antrenorului</Button>}
    </>}
    {scrie && <FormularMesaj sursa={sursa} eticheta="Scrie-i antrenorului" despre={scrie} renunta={() => deschide()}
      trimis={() => { setScrie(undefined); setMesaj({ ok: true, text: 'Am trimis. Răspunsul îl găsești la Mesaje.' }); }} />}
    <Mesaj mesaj={mesaj} />
  </section>;
}
