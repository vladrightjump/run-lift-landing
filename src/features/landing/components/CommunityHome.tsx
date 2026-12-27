import { useEffect } from 'react';
import { META } from '../../../shared/content/meta';
import { groupDefaults } from '../../../shared/content/groupHome';
import type { PublicHomepage } from '../../../shared/lib/homepagePublic';
import { loadGroupHomeSettings } from '../../../shared/lib/groupHomeSettings';
import { FOND, useBaraBrowserului } from '../../../shared/lib/useBaraBrowserului';
import { usePublicQuery } from '../../../shared/lib/usePublicQuery';
import { GroupHome } from './GroupHome';
import { SiteNav } from './SiteNav';
import { TrackFooter } from './TrackFooter';
import marginile from '../../../shared/ui/Margini.module.css';
import styles from './CommunityHome.module.css';

export function CommunityHome({ homepage }: { homepage: PublicHomepage }) {
  const query = usePublicQuery('group-home-settings', loadGroupHomeSettings, true, 60_000);
  const settings = query.data?.value.settings ?? groupDefaults;
  useEffect(() => {
    const previousTitle = document.title;
    document.title = META.title;
    return () => { if (document.title === META.title) document.title = previousTitle; };
  }, []);
  useBaraBrowserului(FOND);

  return <div className={marginile.margini}>
    <div id="home" data-forma="linii" className={styles.pagina}>
      <SiteNav homepage={homepage} programUrl={settings.programUrl} />
      <main className={styles.continut}>
        <GroupHome homepage={homepage} settings={settings} stare={query.data ? 'success' : query.status} />
      </main>
      <TrackFooter programUrl={settings.programUrl} schedule={settings.schedule} trainingLocation={homepage.trainingLocation} />
    </div>
  </div>;
}
