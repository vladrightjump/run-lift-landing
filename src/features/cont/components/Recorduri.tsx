import { useState, type FormEvent } from 'react';
import type { Panou } from '../data/usePanou';
import { ziCuAn } from '../../../shared/lib/formatare';
import { citesteTimp, PROBE, recorduri, scrieTimp } from '../lib/progres';
import { Field, SelectField } from '../../../shared/ui/Field';
import { Button } from '../../../shared/ui/Button';
import { Mesaj, type Raspuns } from './Mesaj';
import kit from './Kit.module.css';
import styles from './Recorduri.module.css';
import { DateField } from '../../../shared/ui/DateField';

export function Recorduri({ sursa, azi }: { sursa: Panou; azi: string }) {
  const [deschis, setDeschis] = useState(false);
  const [mesaj, setMesaj] = useState<Raspuns>();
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
        <Button compact variant="link" disabled={sursa.ocupat === 'dash_result_delete'} onClick={() => void sterge(x.id)}>
          {deSters === x.id ? 'Sigur ștergi?' : 'Șterge'}</Button></li>)}</ul>
    </details>)}
    {deschis ? <form className={kit.form} onSubmit={(e) => void adauga(e)}>
      <SelectField compact label="Proba" name="proba" defaultValue="run_5k">{Object.entries(PROBE).map(([id, nume]) => <option key={id} value={id}>{nume}</option>)}</SelectField>
      <div className={kit.campuri}>
        <Field compact label="Timp" name="timp" placeholder="24:10" autoComplete="off" required maxLength={8} />
        <DateField compact label="Data" name="data" defaultValue={azi} min="2000-01-01" max={azi} required />
      </div>
      <div className={kit.actiuni}>
        <Button compact size="large" type="submit" disabled={sursa.ocupat === 'dash_result_add'}>{sursa.ocupat === 'dash_result_add' ? 'Se salvează…' : 'Salvează rezultatul'}</Button>
        <Button compact variant="secondary" size="small" onClick={() => { setDeschis(false); setMesaj(undefined); }}>Renunță</Button>
      </div>
    </form> : <Button compact variant="secondary" size="small" className={styles.adauga} onClick={() => { setDeschis(true); setMesaj(undefined); }}>Adaugă un rezultat</Button>}
    <Mesaj mesaj={mesaj} />
  </section>;
}
