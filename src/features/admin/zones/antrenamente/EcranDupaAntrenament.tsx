import { EFORTURI } from '../../../../shared/lib/feedback';
import { ziScurta, ziuaSaptamanii } from '../../../../shared/lib/formatare';
import { Button } from '../../../../shared/ui/Button';
import adminStyles from '../../components/AdminStyles.module.css';
import { useDupaAntrenament, type AntrenamentNotat } from './dupaAntrenamentApi';
import { IntreabaOamenii } from './IntreabaOamenii';
import sharedSala from './SalaStyles.module.css';
import styles from './RaspunsuriMembri.module.css';

export function EcranDupaAntrenament() {
  return <section className={styles.pagina} aria-labelledby="admin-dupa-titlu">
    <h2 id="admin-dupa-titlu" className={sharedSala['admin-sala-titlu']}>După antrenament</h2>
    <p>Botul întreabă cum a fost, în privat și în cont. În grup nu scrie nimic. Numele le văd doar organizatorii. Ce v-au scris oamenii e la Conversații.</p>
    <IntreabaOamenii />
    <Raspunsuri />
  </section>;
}

function Raspunsuri() {
  const { date, eroare, reincarca } = useDupaAntrenament();
  if (!date) return eroare
    ? <div className={adminStyles['admin-banner']}><p role="alert">Răspunsurile nu au putut fi încărcate.</p>
      <Button compact variant="ghost" data-css="admin-btn-ghost" onClick={() => void reincarca()}>Reîncearcă</Button></div>
    : <p role="status">Se încarcă răspunsurile…</p>;
  return <>
    <h2>Răspunsuri</h2>
    {!date.length && <p>Niciun răspuns încă.</p>}
    {date.map((a) => <Antrenament key={a.id} antrenament={a} />)}
  </>;
}

function Antrenament({ antrenament: a }: { antrenament: AntrenamentNotat }) {
  // De la cel mai greu în jos: cine n-a făcut față se vede primul.
  const pe = EFORTURI.map((nume, i) => ({ nume, oameni: a.ratings.filter((r) => r.effort === i + 1) })).filter((e) => e.oameni.length).reverse();
  return <article className={styles.om}>
    <h3>{ziuaSaptamanii(a.date)}, {ziScurta(a.date)}</h3>
    <p>{a.ratings.length} {a.ratings.length === 1 ? 'răspuns' : 'răspunsuri'}, {a.came} cu „Vin” la sondaj</p>
    <dl className={styles.efort}>{pe.map(({ nume, oameni }) => <div key={nume}>
      <dt>{nume} ({oameni.length})</dt><dd>{oameni.map((o) => o.name).join(', ')}</dd></div>)}</dl>
  </article>;
}
