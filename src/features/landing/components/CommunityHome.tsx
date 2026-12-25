import { useEffect } from 'react';
import { META } from '../../../shared/content/meta';
import { groupDefaults } from '../../../shared/content/groupHome';
import type { PublicHomepage } from '../../../shared/lib/homepagePublic';
import { INSTAGRAM_URL } from '../../../shared/lib/config';
import { loadGroupHomeSettings } from '../../../shared/lib/groupHomeSettings';
import { useNow } from '../../../shared/lib/useNow';
import { usePublicQuery } from '../../../shared/lib/usePublicQuery';
import { GroupPageLinks } from '../../../shared/ui/GroupPageLinks';
import { OnlineTrainingSection } from '../../../shared/ui/OnlineTrainingSection';
import { PublishedPageBlocks } from '../../../shared/ui/PublishedPageBlocks';
import type { PageBlock } from '../../../shared/content/sitePages';
import { CardAntrenament } from '../../antrenament';
import { TrialTraining, usePublicTrialStare } from '../../trial';
import { EventCard } from './EventCard';
import { GroupHome } from './GroupHome';
import { SiteNav } from './SiteNav';
import { useEveniment } from './useEveniment';
import comun from '../../../shared/ui/Ascuns.module.css';
import styles from './CommunityHome.module.css';

function ModularFirstVisit() {
  const { config, status } = usePublicTrialStare();
  if (config) return <TrialTraining config={config} />;
  return <div className={styles.modularVisit}>
    <a href="/despre-noi#prima-vizita">Află cum poți veni prima dată</a>
    {status === 'error' && <p role="status">Programul antrenamentelor nu este disponibil momentan.</p>}
    {status === 'success' && <p role="status">Momentan nu sunt înscrieri deschise.</p>}
  </div>;
}

/** Homepage-ul grupului, când pagina lui e publicată din blocuri în admin. */
function ModularHome({ blocks }: { blocks: PageBlock[] }) {
  const eveniment = useEveniment(useNow(30_000));
  return <>
    <h1 className={comun.ascuns}>Antrenamente în grup în Chișinău</h1>
    {eveniment && <EventCard eveniment={eveniment} />}
    <PublishedPageBlocks blocks={blocks} renderSystem={block => {
      if (block.kind === 'training-card') return <CardAntrenament label="Programul grupului" />;
      if (block.kind === 'trial') return <ModularFirstVisit />;
      if (block.kind === 'group-links') return <GroupPageLinks training />;
      return null;
    }} />
  </>;
}

export function CommunityHome({ homepage }: { homepage: PublicHomepage }) {
  const query = usePublicQuery('group-home-settings', loadGroupHomeSettings, true, 60_000);
  const settings = query.data?.value.settings ?? groupDefaults;
  const blocks = homepage.pages?.group;
  useEffect(() => {
    const previousTitle = document.title;
    document.title = META.title;
    return () => { if (document.title === META.title) document.title = previousTitle; };
  }, []);

  const online = homepage.pages?.online?.filter(block => block.visible) ?? [];

  return <div className={styles.home} id="home">
    <div className={styles.lumina} aria-hidden="true"><span /><span /><span /></div>
    <div className={styles.frame}>
      <SiteNav homepage={homepage} programUrl={settings.programUrl} online={online.length > 0}
        aboutHref={blocks ? '/despre-noi' : '#despre-noi'} />
      <main>
        {blocks ? <ModularHome blocks={blocks} /> : <GroupHome homepage={homepage} settings={settings} stare={query.data ? 'success' : query.status} />}
        <OnlineTrainingSection blocks={online} />
      </main>
      <footer className={styles.footer}><a className={styles.pastila} href={INSTAGRAM_URL}>Run + Lift pe Instagram</a><a className={styles.pastila} href="/confidentialitate">Confidențialitate</a><a className={styles.pastila} href="#home">Sus în pagină</a></footer>
    </div>
  </div>;
}
