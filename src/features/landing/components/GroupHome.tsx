import type { GroupSettings } from '../../../shared/content/groupHome';
import type { PublicHomepage } from '../../../shared/lib/homepagePublic';
import { useEventConfigSettled } from '../../../shared/lib/useEventConfig';
import { useNow } from '../../../shared/lib/useNow';
import { usePublicTrialStare } from '../../trial';
import { linkRezervare, sesiuneaUrmatoare } from '../lib/rezervare';
import { saptamana, urmatorulAntrenament } from '../lib/saptamana';
import { AboutGroup } from './AboutGroup';
import { EventCard } from './EventCard';
import { EventNotify } from './EventNotify';
import { GroupBooking } from './GroupBooking';
import { GroupGallery } from './GroupGallery';
import { GroupHero } from './GroupHero';
import { useEveniment } from './useEveniment';
import { WeekTrack } from './WeekTrack';
import styles from './GroupHome.module.css';

/** Homepage-ul grupului, cât timp pagina lui nu e publicată din blocuri. `stare` e a setărilor din admin: fotografiile ascunse se știu abia după ele. */
export function GroupHome({ homepage, settings, stare }: { homepage: PublicHomepage; settings: GroupSettings; stare: 'pending' | 'error' | 'success' }) {
  const acum = useNow(30_000);
  const trial = usePublicTrialStare();
  const eveniment = useEveniment(acum);
  const asezat = useEventConfigSettled() && trial.gata;
  const sesiune = sesiuneaUrmatoare(trial.config, acum), rezervare = linkRezervare(trial.config, acum);
  // `null` = botul nu are niciun antrenament programat; atunci nici textul programului nu mai promite unul.
  const program = trial.config?.next_session === null ? '' : settings.schedule;
  const zile = saptamana({ acum, program, sesiune, eveniment });
  const areProgram = zile.some((z) => z.urmeaza);
  const loc = sesiune?.location || homepage.trainingLocation || '';
  // Până răspunde botul, textul programului ar putea promite un antrenament anulat.
  const urmatorul = trial.gata ? urmatorulAntrenament(zile, sesiune, acum) : null;

  return <>
    <GroupHero heading={settings.heading}>
      <GroupBooking trial={trial} rezervare={rezervare} schedule={settings.schedule} location={loc} urmatorul={urmatorul} acum={acum} />
    </GroupHero>
    {/* Locul pistei e păstrat până vin răspunsurile, ca pagina să nu sară. */}
    {!asezat ? <div className={styles.loc} /> : areProgram && <WeekTrack zile={zile} eveniment={eveniment} loc={loc} programUrl={settings.programUrl} rezervare={rezervare} />}
    {eveniment && !zile.some((z) => z.eveniment) && <div className={styles.eveniment}><EventCard eveniment={eveniment} /></div>}
    {asezat && !eveniment && <EventNotify />}
    <AboutGroup settings={settings} />
    {stare === 'success' && <GroupGallery crops={settings.crops} hiddenPhotos={settings.hiddenPhotos} />}
  </>;
}
