import { useState } from 'react';
import { ziLunaOra } from '../../../../shared/lib/formatare';
import { asteaptaRaspuns } from '../../../../shared/lib/obiective';
import adminStyles from '../../components/AdminStyles.module.css';
import { raspundeLaObiectiv, useObiective, type OmCuObiective } from './obiectiveApi';
import { Button } from '../../../../shared/ui/Button';
import { RaspunsLaMembru } from './RaspunsLaMembru';
import sharedSala from './SalaStyles.module.css';
import styles from './RaspunsuriMembri.module.css';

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
      <Button compact variant="ghost" data-css="admin-btn-ghost" onClick={() => void reincarca()}>Reîncearcă</Button></div>
    : <p role="status">Se încarcă obiectivele…</p>;
  const { arata, gol } = FILTRE[filtru];
  const oameni = date.map((om) => ({ ...om, goals: om.goals.filter((o) => arata(o) || recente.includes(o.id)) })).filter((om) => om.goals.length);
  return <section className={styles.pagina} aria-labelledby="admin-obiective-titlu">
    <h2 id="admin-obiective-titlu" className={sharedSala['admin-sala-titlu']}>Obiective</h2>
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
  return <>
    <p className={styles.text}>{o.text}</p>
    <small>{o.achieved_at ? `Atins pe ${ziLunaOra(o.achieved_at)}` : `Scris pe ${ziLunaOra(o.created_at)}`}</small>
    <RaspunsLaMembru text={o.text} raspuns={o} pentruAltul={o.reply !== null && o.reply_to !== o.text ? o.reply_to : null}
      vazut={o.text} trimite={(token, vazut, raspuns) => raspundeLaObiectiv(token, o.id, vazut, raspuns)}
      conflict={{ cod: 'goal_changed', mesaj: 'Membrul a schimbat sau a șters obiectivul. Copiază textul, renunță și deschide din nou.' }} dupa={dupa} />
  </>;
}
