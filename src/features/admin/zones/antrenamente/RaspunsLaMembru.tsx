import { useState, type FormEvent } from 'react';
import { ziLunaOra } from '../../../../shared/lib/formatare';
import { MAX_RASPUNS } from '../../../../shared/lib/obiective';
import { Button } from '../../../../shared/ui/Button';
import { useSesiuneAdmin } from '../../data/adminSession';
import { useAdminMutation } from '../../data/useAdminMutation';
import styles from './RaspunsuriMembri.module.css';

type Props<V> = {
  /** Obiectivul sau nota la care se răspunde. */
  text: string;
  raspuns: { reply: string | null; reply_by: string | null; replied_at: string | null };
  /** Textul pentru care s-a scris răspunsul, când membrul l-a schimbat între timp. */
  pentruAltul?: string | null;
  /** Ce vede organizatorul acum; serverul refuză dacă între timp s-a schimbat. */
  vazut: V;
  trimite: (token: string, vazut: V, raspuns: string) => Promise<unknown>;
  conflict: { cod: string; mesaj: string };
  dupa: () => Promise<unknown>;
};

/** Răspunsul organizatorilor sub ce a scris un membru, cu formularul lui. */
export function RaspunsLaMembru<V>({ text, raspuns: r, pentruAltul, vazut, trimite, conflict, dupa }: Props<V>) {
  const { token, onAuthError, showToast } = useSesiuneAdmin();
  const salvare = useAdminMutation(trimite);
  // Ce era pe ecran la deschidere: reîncărcarea automată nu trebuie să mute răspunsul pe alt text.
  const [deschis, setDeschis] = useState<{ text: string; vazut: V }>();
  const [ocupat, setOcupat] = useState(false);
  const [problema, setProblema] = useState('');
  const seSchimba = !!r.reply && !pentruAltul;
  const salveaza = async (scris: string) => {
    if (!deschis) return;
    setOcupat(true);
    setProblema('');
    try {
      await salvare(token, deschis.vazut, scris);
      setDeschis(undefined);
      showToast({ kind: 'success', msg: scris ? 'Răspuns salvat.' : 'Răspuns șters.' });
      await dupa();
    } catch (err) {
      if (onAuthError(err)) return;
      const schimbat = String(err).includes(conflict.cod);
      setProblema(schimbat ? conflict.mesaj : 'Răspunsul nu a fost salvat. Încearcă din nou.');
      // Formularul își ține textul; la redeschidere se vede ce a scris celălalt.
      if (schimbat) void dupa();
    } finally { setOcupat(false); }
  };
  const laTrimitere = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void salveaza(String(new FormData(event.currentTarget).get('raspuns')).trim());
  };
  return <>
    {r.reply && !deschis && <blockquote>
      <p>{r.reply}</p>
      <small>{r.reply_by} · {ziLunaOra(r.replied_at!)}{pentruAltul && ` · pentru „${pentruAltul}”`}</small>
    </blockquote>}
    {deschis ? <form onSubmit={laTrimitere}>
      <label>Răspuns pentru „{deschis.text}”
        <textarea name="raspuns" rows={3} required maxLength={MAX_RASPUNS} defaultValue={seSchimba ? r.reply! : ''} autoFocus /></label>
      <small>Sfaturi de antrenament, fără detalii despre sănătate sau greutate. Membrul îți vede numele.</small>
      {problema && <p role="alert">{problema}</p>}
      <div className={styles.actiuni}>
        <Button compact type="submit" data-css="admin-btn-accent" disabled={ocupat}>{ocupat ? 'Se salvează…' : 'Salvează răspunsul'}</Button>
        {r.reply && <Button compact variant="ghost" data-css="admin-btn-ghost" disabled={ocupat} onClick={() => void salveaza('')}>Șterge răspunsul</Button>}
        <Button compact variant="ghost" data-css="admin-btn-ghost" disabled={ocupat} onClick={() => setDeschis(undefined)}>Renunță</Button>
      </div>
    </form> : <Button compact variant="ghost" data-css="admin-btn-ghost" aria-label={`${seSchimba ? 'Schimbă răspunsul' : 'Răspunde'}: ${text}`}
      onClick={() => { setProblema(''); setDeschis({ text, vazut }); }}>{seSchimba ? 'Schimbă răspunsul' : 'Răspunde'}</Button>}
  </>;
}
