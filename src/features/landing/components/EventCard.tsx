import { ArrowRightIcon } from '@phosphor-icons/react/ArrowRight';
import { Button } from '../../../shared/ui/Button';
import type { EvenimentPublic } from './useEveniment';
import styles from './EventCard.module.css';

/** Locul evenimentului și butonul de înscriere, la fel pe cadran și pe card. */
export function EventActions({ eveniment }: { eveniment: EvenimentPublic }) {
  return <>
    <p><a className={styles.place} href={eveniment.harta} target="_blank" rel="noopener noreferrer">{eveniment.loc}</a></p>
    {eveniment.inscriere
      ? <Button compact variant="secondary" className={styles.button} href="/inscriere">Înscrie-te la eveniment <ArrowRightIcon weight="bold" aria-hidden="true" /></Button>
      : <p>Înscrierile s-au închis.</p>}
  </>;
}

/** Evenimentul ca panou: pe homepage-ul din blocuri și când e mai departe de o săptămână. */
export function EventCard({ eveniment }: { eveniment: EvenimentPublic }) {
  return <section className={styles.card} aria-labelledby="eveniment-titlu">
    <div>
      <p className={styles.label}>Eveniment</p>
      <h2 id="eveniment-titlu">{eveniment.nume}</h2>
      <p>{eveniment.cand}</p>
    </div>
    <div><EventActions eveniment={eveniment} /></div>
  </section>;
}
