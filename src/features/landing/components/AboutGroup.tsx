import { useId, useState } from 'react';
import { PlusIcon } from '@phosphor-icons/react/Plus';
import { defaultCrop, groupPhotos, type GroupSettings } from '../../../shared/content/groupHome';
import { GroupPhoto } from '../../../shared/ui/GroupPhoto';
import styles from './AboutGroup.module.css';

const TEME = [
  { camp: 'visit', nume: 'Prima vizită', poza: 'mobility-on-the-steps' },
  { camp: 'approach', nume: 'Cum ne antrenăm', poza: 'park-kettlebell-lift' },
  { camp: 'story', nume: 'Povestea noastră', poza: 'park-circuit-team' },
] as const;

/**
 * Grupul, în trei panouri din care unul singur e deschis; fotografia de alături îl urmează.
 * O fotografie scoasă din carusel în admin nu apare nici aici.
 */
export function AboutGroup({ settings, stare }: { settings: GroupSettings; stare: 'pending' | 'error' | 'success' }) {
  const [deschis, deschide] = useState<number | null>(0);
  const [poza, arata] = useState(0);
  const id = useId();
  const vizibile = stare === 'success' ? groupPhotos.filter((photo) => !settings.hiddenPhotos.includes(photo.id)) : [];
  const poze = vizibile.length ? TEME.map((tema, i) => vizibile.find((photo) => photo.id === tema.poza) ?? vizibile[i % vizibile.length]) : [];
  return <section className={styles.despre} id="despre-noi" aria-label="Despre noi">
    <div className={styles.text}>
      <p className={styles.intro}>{settings.intro}</p>
      <div className={styles.panouri}>
        {TEME.map(({ camp, nume }, i) => <div key={camp} className={styles.panou} data-deschis={i === deschis}>
          <h2><button type="button" id={`${id}-${camp}`} aria-expanded={i === deschis} aria-controls={`${id}-${camp}-text`} onClick={() => { deschide(i === deschis ? null : i); arata(i); }}>
            {nume}<span aria-hidden="true" className={styles.semn}><PlusIcon weight="bold" /></span>
          </button></h2>
          <div className={styles.rand} id={`${id}-${camp}-text`} role="region" aria-labelledby={`${id}-${camp}`}><div><p>{settings[camp]}</p></div></div>
        </div>)}
      </div>
    </div>
    {/* Cât se încarcă setările, rama îi păstrează locul fotografiei. */}
    {(stare === 'pending' || poze.length > 0) && <div className={styles.rama}>
      {poze.map((photo, i) => <div key={TEME[i].camp} className={styles.poza} data-aleasa={i === poza} aria-hidden={i !== poza}>
        <GroupPhoto id={photo.id} alt={photo.alt} crop={settings.crops[photo.id] ?? defaultCrop(photo.fit)} />
      </div>)}
    </div>}
  </section>;
}
