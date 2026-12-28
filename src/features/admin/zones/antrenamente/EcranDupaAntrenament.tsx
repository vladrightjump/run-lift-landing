import { EFORTURI } from '../../../../shared/lib/feedback';
import { ziLunaOra, ziScurta, ziuaSaptamanii } from '../../../../shared/lib/formatare';
import { Button } from '../../../../shared/ui/Button';
import adminStyles from '../../components/AdminStyles.module.css';
import { raspundeLaNota, useDupaAntrenament, type AntrenamentNotat } from './dupaAntrenamentApi';
import { IntreabaOamenii } from './IntreabaOamenii';
import { RaspunsLaMembru } from './RaspunsLaMembru';
import sharedSala from './SalaStyles.module.css';
import styles from './RaspunsuriMembri.module.css';

export function EcranDupaAntrenament() {
  return <section className={styles.pagina} aria-labelledby="admin-dupa-titlu">
    <h2 id="admin-dupa-titlu" className={sharedSala['admin-sala-titlu']}>După antrenament</h2>
    <p>Botul întreabă cum a fost, în privat și în cont. În grup nu scrie nimic. Numele le văd doar organizatorii.</p>
    <IntreabaOamenii />
    <Raspunsuri />
  </section>;
}

function Raspunsuri() {
  const { date, eroare, reincarca, noteFaraRaspuns } = useDupaAntrenament();
  if (!date) return eroare
    ? <div className={adminStyles['admin-banner']}><p role="alert">Răspunsurile nu au putut fi încărcate.</p>
      <Button compact variant="ghost" data-css="admin-btn-ghost" onClick={() => void reincarca()}>Reîncearcă</Button></div>
    : <p role="status">Se încarcă răspunsurile…</p>;
  return <>
    <h2>Răspunsuri</h2>
    {date.some((a) => a.notes.length) && <p role="status">{noteFaraRaspuns === 0 ? 'Toate notele au răspuns.'
      : noteFaraRaspuns === 1 ? 'O notă așteaptă răspuns.' : `${noteFaraRaspuns} note așteaptă răspuns.`}</p>}
    {!date.length && <p>Niciun răspuns încă.</p>}
    {date.map((a) => <Antrenament key={a.id} antrenament={a} dupa={reincarca} />)}
  </>;
}

function Antrenament({ antrenament: a, dupa }: { antrenament: AntrenamentNotat; dupa: () => Promise<unknown> }) {
  // De la cel mai greu în jos: cine n-a făcut față se vede primul.
  const pe = EFORTURI.map((nume, i) => ({ nume, oameni: a.ratings.filter((r) => r.effort === i + 1) })).filter((e) => e.oameni.length).reverse();
  return <article className={styles.om}>
    <h3>{ziuaSaptamanii(a.date)}, {ziScurta(a.date)}</h3>
    <p>{a.ratings.length} {a.ratings.length === 1 ? 'răspuns' : 'răspunsuri'}, {a.came} cu „Vin” la sondaj</p>
    {pe.length > 0 && <dl className={styles.efort}>{pe.map(({ nume, oameni }) => <div key={nume}>
      <dt>{nume} ({oameni.length})</dt><dd>{oameni.map((o) => o.name).join(', ')}</dd></div>)}</dl>}
    {a.notes.length > 0 && <ul>{a.notes.map((n) => <li key={n.id}>
      <p className={styles.text}>{n.text}</p>
      <small>{n.name} · {ziLunaOra(n.created_at)}</small>
      <RaspunsLaMembru text={n.text} raspuns={n} vazut={n.reply} trimite={(token, vazut, raspuns) => raspundeLaNota(token, n.id, vazut, raspuns)}
        conflict={{ cod: 'note_changed', mesaj: 'Alt organizator a răspuns între timp. Copiază textul, renunță și deschide din nou.' }} dupa={dupa} />
    </li>)}</ul>}
  </article>;
}
