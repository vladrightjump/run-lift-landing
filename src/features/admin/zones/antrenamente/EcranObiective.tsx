import { useState, type FormEvent } from 'react';
import { ziLunaOra } from '../../../../shared/lib/formatare';
import { asteaptaRaspuns, MAX_RASPUNS } from '../../../../shared/lib/obiective';
import adminStyles from '../../components/AdminStyles.module.css';
import adminRoot from '../../components/RadacinaAdmin.module.css';
import { useSesiuneAdmin } from '../../data/adminSession';
import { useAdminMutation } from '../../data/useAdminMutation';
import { raspundeLaObiectiv, useObiective, type OmCuObiective } from './obiectiveApi';
import sharedSala from './SalaStyles.module.css';
import styles from './EcranObiective.module.css';

type Obiectiv = OmCuObiective['goals'][number];
const FILTRE = {
  asteapta: { nume: 'De răspuns', arata: asteaptaRaspuns, gol: 'Toate obiectivele au răspuns.' },
  toate: { nume: 'Toate', arata: () => true, gol: 'Niciun membru nu a scris încă un obiectiv. Îl pot scrie în cont sau cu /profil în bot.' },
  atinse: { nume: 'Atinse', arata: (o: Obiectiv) => !!o.achieved_at, gol: 'Niciun obiectiv atins încă.' },
};
type Filtru = keyof typeof FILTRE;

const prezenta = (n: number) => n === 0 ? 'Niciun „Vin” în ultimele 30 de zile'
  : `${n} ${n === 1 ? 'antrenament' : 'antrenamente'} cu „Vin” în ultimele 30 de zile`;

export function EcranObiective() {
  const { date, eroare, reincarca, faraRaspuns } = useObiective();
  const [filtru, setFiltru] = useState<Filtru>('asteapta');
  // Obiectivul deschis rămâne pe ecran și după ce primește răspuns, altfel dispare sub ochii celui care a scris.
  const [recente, setRecente] = useState<string[]>([]);
  if (!date) return eroare
    ? <div className={adminStyles['admin-banner']}><p role="alert">Obiectivele nu au putut fi încărcate.</p>
      <button type="button" className={adminRoot['admin-btn-ghost']} data-css="admin-btn-ghost" onClick={() => void reincarca()}>Reîncearcă</button></div>
    : <p role="status">Se încarcă obiectivele…</p>;
  const { arata, gol } = FILTRE[filtru];
  const oameni = date.map((om) => ({ ...om, goals: om.goals.filter((o) => arata(o) || recente.includes(o.id)) })).filter((om) => om.goals.length);
  return <section className={styles.pagina} aria-labelledby="admin-obiective-titlu">
    <h2 id="admin-obiective-titlu">Obiective</h2>
    <p>Răspunsul îl vede doar membrul, sub obiectivul lui. Dacă are Telegram, botul îl anunță în privat.</p>
    <div className={styles.filtre} role="group" aria-label="Filtrează obiectivele">
      {(Object.keys(FILTRE) as Filtru[]).map((cheie) => <button key={cheie} type="button" className={sharedSala['admin-sala-filtru']}
        aria-pressed={filtru === cheie} onClick={() => { setFiltru(cheie); setRecente([]); }}>
        {FILTRE[cheie].nume}{cheie === 'asteapta' && ` (${faraRaspuns})`}</button>)}
    </div>
    {!oameni.length && <p>{gol}</p>}
    {oameni.map((om) => <article key={om.person} className={styles.om}>
      <h3>{om.name}{om.username && <small> @{om.username}</small>}</h3>
      {om.came !== null && <p>{prezenta(om.came)}</p>}
      <ul>{om.goals.map((o) => <li key={o.id}>
        <RandObiectiv obiectiv={o} dupa={async () => { setRecente((r) => [...r, o.id]); await reincarca(); }} /></li>)}</ul>
    </article>)}
  </section>;
}

function RandObiectiv({ obiectiv: o, dupa }: { obiectiv: Obiectiv; dupa: () => Promise<void> }) {
  const { token, onAuthError, showToast } = useSesiuneAdmin();
  const trimite = useAdminMutation(raspundeLaObiectiv);
  const [deschis, setDeschis] = useState(false);
  const [ocupat, setOcupat] = useState(false);
  const [problema, setProblema] = useState('');
  // Obiectivul din clipa deschiderii: reîncărcarea automată nu trebuie să mute răspunsul pe alt text.
  const [vazut, setVazut] = useState(o.text);
  const schimbat = o.reply !== null && o.reply_to !== o.text;
  const salveaza = async (text: string) => {
    setOcupat(true);
    setProblema('');
    try {
      await trimite(token, o.id, vazut, text);
      setDeschis(false);
      showToast({ kind: 'success', msg: text ? 'Răspuns salvat.' : 'Răspuns șters.' });
      await dupa();
    } catch (err) {
      if (!onAuthError(err)) setProblema(String(err).includes('goal_changed')
        ? 'Membrul a schimbat sau a șters obiectivul. Copiază textul, renunță și deschide din nou.'
        : 'Răspunsul nu a fost salvat. Încearcă din nou.');
    } finally { setOcupat(false); }
  };
  const laTrimitere = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void salveaza(String(new FormData(event.currentTarget).get('raspuns')).trim());
  };
  return <>
    <p className={styles.obiectiv}>{o.text}</p>
    <small>{o.achieved_at ? `Atins pe ${ziLunaOra(o.achieved_at)}` : `Scris pe ${ziLunaOra(o.created_at)}`}</small>
    {o.reply && !deschis && <blockquote>
      <p>{o.reply}</p>
      <small>{o.reply_by} · {ziLunaOra(o.replied_at!)}{schimbat && ` · pentru „${o.reply_to}”`}</small>
    </blockquote>}
    {deschis ? <form onSubmit={laTrimitere}>
      <label>Răspuns pentru „{vazut}”
        <textarea name="raspuns" rows={3} required maxLength={MAX_RASPUNS} defaultValue={schimbat ? '' : o.reply ?? ''} autoFocus /></label>
      <small>Sfaturi de antrenament, fără detalii despre sănătate sau greutate. Membrul îți vede numele.</small>
      {problema && <p role="alert">{problema}</p>}
      <div className={styles.actiuni}>
        <button className={adminStyles['admin-btn-accent']} data-css="admin-btn-accent" disabled={ocupat}>{ocupat ? 'Se salvează…' : 'Salvează răspunsul'}</button>
        {o.reply && <button type="button" className={adminRoot['admin-btn-ghost']} data-css="admin-btn-ghost" disabled={ocupat} onClick={() => void salveaza('')}>Șterge răspunsul</button>}
        <button type="button" className={adminRoot['admin-btn-ghost']} data-css="admin-btn-ghost" disabled={ocupat} onClick={() => setDeschis(false)}>Renunță</button>
      </div>
    </form> : <button type="button" className={adminRoot['admin-btn-ghost']} data-css="admin-btn-ghost" aria-label={`${o.reply && !schimbat ? 'Schimbă răspunsul' : 'Răspunde'}: ${o.text}`}
      onClick={() => { setVazut(o.text); setProblema(''); setDeschis(true); }}>{o.reply && !schimbat ? 'Schimbă răspunsul' : 'Răspunde'}</button>}
  </>;
}
