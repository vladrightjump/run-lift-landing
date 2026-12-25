import { useState, type FormEvent } from 'react';
import type { Goal } from '../../../shared/lib/member';
import { MAX_OBIECTIVE } from '../../../shared/lib/obiective';
import type { Panou } from '../data/usePanou';
import { ziCuAn } from '../../../shared/lib/formatare';
import { Field } from '../../../shared/ui/Field';
import { Button } from '../../../shared/ui/Button';
import { Mesaj, type Raspuns } from './Mesaj';
import kit from './Kit.module.css';
import styles from './ObiectiveleMele.module.css';

const NOU_MS = 7 * 86_400_000;

function RaspunsPrimit({ obiectiv: o, acum }: { obiectiv: Goal; acum: number }) {
  if (!o.reply) return null;
  return <div className={styles.raspuns}>
    <strong>Răspunsul organizatorilor{!o.achieved_at && acum - Date.parse(o.replied_at!) < NOU_MS && <span className={kit.pill} data-tone="ok">Nou</span>}</strong>
    <p>{o.reply}</p>
    <small>{o.reply_by} · {ziCuAn(o.replied_at!.slice(0, 10))}{o.reply_to !== o.text && ` · pentru „${o.reply_to}”`}</small>
  </div>;
}

/** Obiectivele scrise cu vorbele omului, cu răspunsul organizatorilor. Cel pe luni, în cifre, stă în „Progres”. */
export function ObiectiveleMele({ sursa, lista, acum }: { sursa: Panou; lista: Goal[]; acum: number }) {
  /** Obiectivul care se scrie acum; `nou` pentru unul care nu există încă. */
  const [deschis, setDeschis] = useState<string>();
  const [mesaj, setMesaj] = useState<Raspuns>();
  const ocupat = sursa.ocupat === 'dash_goals';
  const active = lista.filter((o) => !o.achieved_at);
  const atinse = lista.filter((o) => o.achieved_at);
  const loc = (fara?: string) => MAX_OBIECTIVE - active.filter((o) => o.id !== fara).reduce((suma, o) => suma + o.text.length + 1, 0);
  const deschide = (id?: string) => { setDeschis(id); setMesaj(undefined); };
  const trimite = async (date: object, reusita: string) => {
    setMesaj(undefined);
    try {
      await sursa.trimite('dash_goals', date);
      setDeschis(undefined);
      setMesaj({ ok: true, text: reusita });
    } catch { setMesaj({ ok: false, text: 'Lista nu a fost salvată. Încearcă din nou.' }); }
  };
  const salveaza = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const text = String(new FormData(event.currentTarget).get('goal')).trim();
    if (text) void trimite(deschis === 'nou' ? { op: 'add', text } : { op: 'edit', id: deschis, text }, 'Obiectiv salvat.');
  };
  const ales = active.find((o) => o.id === deschis);
  return <section className={kit.sectiune}><h2>Obiectivele mele</h2>
    {deschis === 'nou' || ales ? <form className={kit.form} onSubmit={salveaza}>
      <Field compact label={ales ? 'Schimbă obiectivul' : 'La ce lucrezi acum?'} name="goal" defaultValue={ales?.text} maxLength={loc(ales?.id)} placeholder="Primii 5 km fără pauză" autoComplete="off" required autoFocus />
      <p>Îl văd și organizatorii, ca să te poată ajuta.</p>
      <div className={kit.actiuni}>
        <Button compact size="large" type="submit" disabled={ocupat}>{ocupat ? 'Se salvează…' : 'Salvează'}</Button>
        {ales && <Button compact variant="secondary" size="small" disabled={ocupat}
          onClick={() => void trimite({ op: 'delete', id: ales.id }, 'Obiectiv șters.')}>Șterge</Button>}
        <Button compact variant="secondary" size="small" disabled={ocupat} onClick={() => deschide()}>Renunță</Button>
      </div>
    </form> : <>
      {active.length ? <ul className={styles.lista}>{active.map((o) => <li key={o.id}>
        <p>{o.text}</p>
        <RaspunsPrimit obiectiv={o} acum={acum} />
        <div>
          <Button compact variant="link" disabled={ocupat} aria-label={`L-am atins: ${o.text}`}
            onClick={() => void trimite({ op: 'achieve', id: o.id }, 'Felicitări! L-am trecut la obiective atinse.')}>L-am atins</Button>
          <Button compact variant="link" aria-label={`Schimbă: ${o.text}`} onClick={() => deschide(o.id)}>Schimbă</Button>
        </div></li>)}</ul>
        : <p>Scrie la ce lucrezi. Organizatorii văd lista și îți pot răspunde aici.</p>}
      {loc() > 0 ? <Button compact variant="secondary" size="small" onClick={() => deschide('nou')}>Adaugă un obiectiv</Button>
        : <p>Lista e plină. Schimbă sau șterge un obiectiv ca să adaugi altul.</p>}
      {atinse.length > 0 && <details className={styles.atinse}><summary>Obiective atinse ({atinse.length})</summary>
        <ul className={styles.lista}>{atinse.map((o) => <li key={o.id}>
          <p>{o.text}</p><small>Atins pe {ziCuAn(o.achieved_at!.slice(0, 10))}</small>
          <RaspunsPrimit obiectiv={o} acum={acum} />
          <div>
            {loc() > o.text.length && <Button compact variant="link" disabled={ocupat} aria-label={`Încă lucrez la el: ${o.text}`}
              onClick={() => void trimite({ op: 'reopen', id: o.id }, 'Obiectivul e din nou în listă.')}>Încă lucrez la el</Button>}
            <Button compact variant="link" disabled={ocupat} aria-label={`Șterge: ${o.text}`}
              onClick={() => void trimite({ op: 'delete', id: o.id }, 'Obiectiv șters.')}>Șterge</Button>
          </div></li>)}</ul></details>}
    </>}
    <Mesaj mesaj={mesaj} />
  </section>;
}
