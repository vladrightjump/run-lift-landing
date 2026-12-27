import { useRef, useState, type FormEvent } from 'react';
import { ziScurta, ziuaSaptamanii } from '../../../shared/lib/formatare';
import { MAX_MESAJ } from '../../../shared/lib/mesaje';
import { Button } from '../../../shared/ui/Button';
import { TextareaField } from '../../../shared/ui/Field';
import type { Panou } from '../data/usePanou';
import { Mesaj } from './Mesaj';
import kit from './Kit.module.css';

export type Despre = { session: string; date: string };

/** Un mesaj pentru organizatori; cu `despre`, legat de un antrenament. */
export function FormularMesaj({ sursa, eticheta, despre, trimis, renunta }: {
  sursa: Panou; eticheta: string; despre?: Despre; trimis: () => void; renunta: () => void;
}) {
  const [eroare, setEroare] = useState('');
  // Același id la reîncercare: un răspuns pierdut pe drum nu trimite mesajul de două ori.
  const [request] = useState(() => crypto.randomUUID());
  const seTrimite = useRef(false);
  const ocupat = sursa.ocupat === 'dash_write';
  const trimite = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const text = String(new FormData(event.currentTarget).get('mesaj')).trim();
    if (!text || seTrimite.current) return;
    seTrimite.current = true;
    setEroare('');
    try {
      await sursa.trimite('dash_write', { text, request, session: despre?.session });
      trimis();
    } catch (e) {
      setEroare(String(e).includes('message_too_many') ? 'Ai trimis deja 20 de mesaje astăzi. Pentru mai mult, vorbește direct cu un organizator.'
        : 'Mesajul nu a plecat. Încearcă din nou.');
    } finally { seTrimite.current = false; }
  };
  return <form className={kit.form} onSubmit={(e) => void trimite(e)}>
    <TextareaField compact label={eticheta} name="mesaj" rows={3} maxLength={MAX_MESAJ} required autoFocus
      hint={despre ? `Despre antrenamentul de ${ziuaSaptamanii(despre.date)}, ${ziScurta(despre.date)}.` : 'Îl văd doar organizatorii, cu numele tău.'}
      placeholder={despre ? 'Ce a mers, ce te-a durut, ce ai vrea altfel' : undefined} />
    <Mesaj mesaj={eroare ? { text: eroare } : undefined} />
    <div className={kit.actiuni}>
      <Button compact size="large" type="submit" disabled={ocupat}>{ocupat ? 'Se trimite…' : 'Trimite'}</Button>
      <Button compact variant="secondary" size="small" disabled={ocupat} onClick={renunta}>Renunță</Button>
    </div>
  </form>;
}
