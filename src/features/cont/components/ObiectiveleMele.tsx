import { useState, type FormEvent } from 'react';
import type { Goal } from '../../../shared/lib/member';
import { MAX_OBIECTIVE } from '../../../shared/lib/obiective';
import type { Panou } from '../data/usePanou';
import { ziCuAn } from '../lib/date';
import kit from './Kit.module.css';
import formular from './Formular.module.css';
import styles from './ObiectiveleMele.module.css';

const NOU_MS = 7 * 86_400_000;

function Raspuns({ obiectiv: o, acum }: { obiectiv: Goal; acum: number }) {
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
  const [mesaj, setMesaj] = useState<{ text: string; ok: boolean }>();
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
    {deschis === 'nou' || ales ? <form className={formular.form} onSubmit={salveaza}>
      <label>{ales ? 'Schimbă obiectivul' : 'La ce lucrezi acum?'}
        <input name="goal" defaultValue={ales?.text} maxLength={loc(ales?.id)} placeholder="Primii 5 km fără pauză" autoComplete="off" required autoFocus /></label>
      <p>Îl văd și organizatorii, ca să te poată ajuta.</p>
      <div className={formular.actiuni}>
        <button className={kit.principal} disabled={ocupat}>{ocupat ? 'Se salvează…' : 'Salvează'}</button>
        {ales && <button type="button" className={kit.buton} disabled={ocupat}
          onClick={() => void trimite({ op: 'delete', id: ales.id }, 'Obiectiv șters.')}>Șterge</button>}
        <button type="button" className={kit.buton} disabled={ocupat} onClick={() => deschide()}>Renunță</button>
      </div>
    </form> : <>
      {active.length ? <ul className={styles.lista}>{active.map((o) => <li key={o.id}>
        <p>{o.text}</p>
        <Raspuns obiectiv={o} acum={acum} />
        <div>
          <button type="button" className={kit.legatura} disabled={ocupat} aria-label={`L-am atins: ${o.text}`}
            onClick={() => void trimite({ op: 'achieve', id: o.id }, 'Felicitări! L-am trecut la obiective atinse.')}>L-am atins</button>
          <button type="button" className={kit.legatura} aria-label={`Schimbă: ${o.text}`} onClick={() => deschide(o.id)}>Schimbă</button>
        </div></li>)}</ul>
        : <p>Scrie la ce lucrezi. Organizatorii văd lista și îți pot răspunde aici.</p>}
      {loc() > 0 ? <button type="button" className={kit.buton} onClick={() => deschide('nou')}>Adaugă un obiectiv</button>
        : <p>Lista e plină. Schimbă sau șterge un obiectiv ca să adaugi altul.</p>}
      {atinse.length > 0 && <details className={styles.atinse}><summary>Obiective atinse ({atinse.length})</summary>
        <ul className={styles.lista}>{atinse.map((o) => <li key={o.id}>
          <p>{o.text}</p><small>Atins pe {ziCuAn(o.achieved_at!.slice(0, 10))}</small>
          <Raspuns obiectiv={o} acum={acum} />
          <div>
            {loc() > o.text.length && <button type="button" className={kit.legatura} disabled={ocupat} aria-label={`Încă lucrez la el: ${o.text}`}
              onClick={() => void trimite({ op: 'reopen', id: o.id }, 'Obiectivul e din nou în listă.')}>Încă lucrez la el</button>}
            <button type="button" className={kit.legatura} disabled={ocupat} aria-label={`Șterge: ${o.text}`}
              onClick={() => void trimite({ op: 'delete', id: o.id }, 'Obiectiv șters.')}>Șterge</button>
          </div></li>)}</ul></details>}
    </>}
    {mesaj && <p role={mesaj.ok ? 'status' : 'alert'} className={mesaj.ok ? kit.reusit : kit.eroare}>{mesaj.text}</p>}
  </section>;
}
