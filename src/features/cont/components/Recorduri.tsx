import { useState, type FormEvent } from 'react';
import type { Panou } from '../data/usePanou';
import { ziCuAn } from '../lib/date';
import { citesteTimp, PROBE, recorduri, scrieTimp } from '../lib/progres';
import kit from './Kit.module.css';
import formular from './Formular.module.css';
import styles from './Recorduri.module.css';

export function Recorduri({ sursa, azi }: { sursa: Panou; azi: string }) {
  const [deschis, setDeschis] = useState(false);
  const [mesaj, setMesaj] = useState<{ text: string; ok: boolean }>();
  const [deSters, setDeSters] = useState<string>();
  const lista = recorduri(sursa.panou!.results);
  const adauga = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const date = new FormData(event.currentTarget);
    const seconds = citesteTimp(String(date.get('timp')));
    if (seconds === null) { setMesaj({ ok: false, text: 'Scrie timpul ca 24:10 sau 1:05:09.' }); return; }
    setMesaj(undefined);
    try {
      await sursa.trimite('dash_result_add', { kind: date.get('proba'), seconds, done_on: date.get('data') });
      setDeschis(false);
      setMesaj({ ok: true, text: 'Rezultat salvat.' });
    } catch { setMesaj({ ok: false, text: 'Rezultatul nu a fost salvat. Încearcă din nou.' }); }
  };
  const sterge = async (id: string) => {
    if (deSters !== id) { setDeSters(id); return; }
    setMesaj(undefined);
    try { await sursa.trimite('dash_result_delete', { id }); setDeSters(undefined); }
    catch { setMesaj({ ok: false, text: 'Rezultatul nu a fost șters. Încearcă din nou.' }); }
  };
  return <section className={kit.sectiune}><h2>Recordurile mele</h2>
    {!lista.length && !deschis && <p>Trece un timp la alergare sau la o stație HYROX și vezi cum scade. Doar tu îl vezi.</p>}
    {lista.map((r) => <details className={styles.proba} key={r.kind}>
      <summary><span>{r.nume}<small>{ziCuAn(r.record.done_on)}{r.castig !== null && <b> · cu {scrieTimp(r.castig)} mai rapid</b>}</small></span>
        <strong>{scrieTimp(r.record.seconds)}</strong></summary>
      <ul>{r.toate.map((x) => <li key={x.id}><span>{ziCuAn(x.done_on)} · {scrieTimp(x.seconds)}</span>
        <button type="button" className={kit.legatura} disabled={sursa.ocupat === 'dash_result_delete'} onClick={() => void sterge(x.id)}>
          {deSters === x.id ? 'Sigur ștergi?' : 'Șterge'}</button></li>)}</ul>
    </details>)}
    {deschis ? <form className={formular.form} onSubmit={(e) => void adauga(e)}>
      <label>Proba<select name="proba" defaultValue="run_5k">{Object.entries(PROBE).map(([id, nume]) => <option key={id} value={id}>{nume}</option>)}</select></label>
      <div className={formular.campuri}>
        <label>Timp<input name="timp" placeholder="24:10" autoComplete="off" required maxLength={8} /></label>
        <label>Data<input name="data" type="date" defaultValue={azi} min="2000-01-01" max={azi} required /></label>
      </div>
      <div className={formular.actiuni}>
        <button className={kit.principal} disabled={sursa.ocupat === 'dash_result_add'}>{sursa.ocupat === 'dash_result_add' ? 'Se salvează…' : 'Salvează rezultatul'}</button>
        <button type="button" className={kit.buton} onClick={() => { setDeschis(false); setMesaj(undefined); }}>Renunță</button>
      </div>
    </form> : <button type="button" className={`${kit.buton} ${styles.adauga}`} onClick={() => { setDeschis(true); setMesaj(undefined); }}>Adaugă un rezultat</button>}
    {mesaj && <p role={mesaj.ok ? 'status' : 'alert'} className={mesaj.ok ? kit.reusit : kit.eroare}>{mesaj.text}</p>}
  </section>;
}
