import { useState, type FormEvent } from 'react';
import { memberRequest, type Portal } from '../../../shared/lib/member';
import { MAX_OBIECTIVE, obiective } from '../../../shared/lib/obiective';
import kit from './Kit.module.css';
import formular from './Formular.module.css';
import styles from './ObiectiveleMele.module.css';

/** Obiectivele scrise cu vorbele omului. Cel pe luni, în cifre, stă în „Progres”. */
export function ObiectiveleMele({ member, update, editeaza }: {
  member: Portal; update: (value: Portal) => void; editeaza: () => void;
}) {
  /** Locul din listă care se scrie acum; după ultimul înseamnă unul nou. */
  const [deschis, setDeschis] = useState<number>();
  const [ocupat, setOcupat] = useState(false);
  const [mesaj, setMesaj] = useState<{ text: string; ok: boolean }>();
  const lista = obiective(member.goal);
  const nou = deschis === lista.length;
  const loc = (fara?: number) => MAX_OBIECTIVE - lista.filter((_, i) => i !== fara).reduce((suma, o) => suma + o.length + 1, 0);
  const deschide = (i: number) => {
    // Serverul salvează profilul întreg și cere numele complet.
    if (!member.first_name || !member.last_name) { editeaza(); return; }
    setDeschis(i);
    setMesaj(undefined);
  };
  const trimite = async (noua: string[], reusita: string) => {
    setOcupat(true);
    setMesaj(undefined);
    try {
      update(await memberRequest(member.user_id, 'profile', { first_name: member.first_name, last_name: member.last_name, goal: noua.join('\n') }));
      setDeschis(undefined);
      setMesaj({ ok: true, text: reusita });
    } catch { setMesaj({ ok: false, text: 'Lista nu a fost salvată. Încearcă din nou.' }); }
    finally { setOcupat(false); }
  };
  const salveaza = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const text = String(new FormData(event.currentTarget).get('goal')).trim();
    if (text) void trimite(nou ? [...lista, text] : lista.map((o, i) => i === deschis ? text : o), 'Obiectiv salvat.');
  };
  return <section className={kit.sectiune}><h2>Obiectivele mele</h2>
    {deschis !== undefined ? <form className={formular.form} onSubmit={salveaza}>
      <label>{nou ? 'La ce lucrezi acum?' : 'Schimbă obiectivul'}
        <input name="goal" defaultValue={lista[deschis]} maxLength={loc(deschis)} placeholder="Primii 5 km fără pauză" autoComplete="off" required autoFocus /></label>
      <p>Îl văd și organizatorii, ca să te poată ajuta.</p>
      <div className={formular.actiuni}>
        <button className={kit.principal} disabled={ocupat}>{ocupat ? 'Se salvează…' : 'Salvează'}</button>
        {!nou && <button type="button" className={kit.buton} disabled={ocupat}
          onClick={() => void trimite(lista.filter((_, i) => i !== deschis), 'Obiectiv șters.')}>Șterge</button>}
        <button type="button" className={kit.buton} disabled={ocupat} onClick={() => { setDeschis(undefined); setMesaj(undefined); }}>Renunță</button>
      </div>
    </form> : <>
      {lista.length ? <ul className={styles.lista}>{lista.map((o, i) => <li key={i} className={kit.rand}><span>{o}</span>
        <button type="button" className={kit.legatura} aria-label={`Schimbă: ${o}`} onClick={() => deschide(i)}>Schimbă</button></li>)}</ul>
        : <p>Scrie la ce lucrezi. Organizatorii văd lista și te pot ajuta.</p>}
      {loc() > 0 ? <button type="button" className={kit.buton} onClick={() => deschide(lista.length)}>Adaugă un obiectiv</button>
        : <p>Lista e plină. Schimbă sau șterge un obiectiv ca să adaugi altul.</p>}
    </>}
    {mesaj && <p role={mesaj.ok ? 'status' : 'alert'} className={mesaj.ok ? kit.reusit : kit.eroare}>{mesaj.text}</p>}
  </section>;
}
