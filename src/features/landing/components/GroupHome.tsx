import type { GroupSettings } from '../../../shared/content/groupHome';
import type { PublicHomepage } from '../../../shared/lib/homepagePublic';
import { aziLaChisinau } from '../../../shared/lib/formatare';
import { useEventConfigSettled } from '../../../shared/lib/useEventConfig';
import { useNow } from '../../../shared/lib/useNow';
import { usePublicTrialStare } from '../../trial';
import { saptamana } from '../lib/saptamana';
import { AboutGroup } from './AboutGroup';
import { EventCard } from './EventCard';
import { GroupBooking } from './GroupBooking';
import { GroupGallery } from './GroupGallery';
import { GroupHero } from './GroupHero';
import { useEveniment } from './useEveniment';
import { WeekDial } from './WeekDial';
import styles from './GroupHome.module.css';

/** Homepage-ul grupului, cât timp pagina lui nu e publicată din blocuri. `stare` e a setărilor din admin: fotografiile ascunse se știu abia după ele. */
export function GroupHome({ homepage, settings, stare }: { homepage: PublicHomepage; settings: GroupSettings; stare: 'pending' | 'error' | 'success' }) {
  const acum = useNow(30_000);
  const trial = usePublicTrialStare();
  const eveniment = useEveniment(acum);
  const asezat = useEventConfigSettled() && trial.gata;
  const urmatoarea = trial.config?.next_session;
  const sesiune = urmatoarea && Date.parse(urmatoarea.starts_at) > acum ? urmatoarea : null;
  // `null` = botul nu are niciun antrenament programat; atunci nici textul programului nu mai promite unul.
  const program = urmatoarea === null ? '' : settings.schedule;
  const zile = saptamana({ acum, program, sesiune, eveniment });
  const areProgram = zile.some((z) => z.urmeaza);
  const peCadran = sesiune !== null && zile.find((z) => z.iso === aziLaChisinau(Date.parse(sesiune.starts_at)))?.urmeaza === 'grup';

  return <>
    <GroupHero heading={settings.heading}>
      <GroupBooking trial={trial} schedule={settings.schedule} location={sesiune?.location || homepage.trainingLocation || ''} sesiune={sesiune} peCadran={peCadran} />
    </GroupHero>
    {/* Locul cadranului e păstrat până vin răspunsurile, ca pagina să nu sară. */}
    {!asezat ? <div className={styles.loc} /> : areProgram && <WeekDial zile={zile} acum={acum} program={program} eveniment={eveniment} />}
    {eveniment && !zile.some((z) => z.eveniment) && <div className={styles.eveniment}><EventCard eveniment={eveniment} /></div>}
    <AboutGroup settings={settings} stare={stare} />
    {stare === 'success' && <GroupGallery crops={settings.crops} hiddenPhotos={settings.hiddenPhotos} />}
  </>;
}
