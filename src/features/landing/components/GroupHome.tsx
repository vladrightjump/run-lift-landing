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

/** Homepage-ul grupului, cât timp pagina lui nu e publicată din blocuri. `incarcat`: au venit setările din admin. */
export function GroupHome({ homepage, settings, incarcat }: { homepage: PublicHomepage; settings: GroupSettings; incarcat: boolean }) {
  const acum = useNow(30_000);
  const trial = usePublicTrialStare();
  const eveniment = useEveniment(acum);
  const asezat = useEventConfigSettled() && trial.gata;
  const urmatoarea = trial.config?.next_session;
  const sesiune = urmatoarea && Date.parse(urmatoarea.starts_at) > acum ? urmatoarea : null;
  const zile = saptamana({ acum, program: settings.schedule, sesiune, eveniment });
  const areProgram = zile.some((z) => z.urmeaza);
  const departe = sesiune !== null && !zile.some((z) => z.iso === aziLaChisinau(Date.parse(sesiune.starts_at)));

  return <>
    <GroupHero heading={settings.heading}>
      <GroupBooking trial={trial} schedule={settings.schedule} location={sesiune?.location || homepage.trainingLocation || ''} sesiune={sesiune} departe={departe} />
    </GroupHero>
    {/* Locul cadranului e păstrat până vin răspunsurile, ca pagina să nu sară. */}
    {!asezat ? <div className={styles.loc} /> : areProgram && <WeekDial zile={zile} acum={acum} program={settings.schedule} eveniment={eveniment} />}
    {eveniment && !zile.some((z) => z.eveniment) && <div className={styles.eveniment}><EventCard eveniment={eveniment} /></div>}
    <AboutGroup settings={settings} cuPoze={incarcat} />
    {incarcat && <GroupGallery crops={settings.crops} hiddenPhotos={settings.hiddenPhotos} />}
  </>;
}
