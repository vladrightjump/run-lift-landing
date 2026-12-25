import { useEffect } from 'react';
import { META } from '../../../shared/content/meta';
import { groupDefaults } from '../../../shared/content/groupHome';
import type { PublicHomepage } from '../../../shared/lib/homepagePublic';
import { INSTAGRAM_URL } from '../../../shared/lib/config';
import { loadGroupHomeSettings } from '../../../shared/lib/groupHomeSettings';
import { usePublicQuery } from '../../../shared/lib/usePublicQuery';
import { GroupPageLinks } from '../../../shared/ui/GroupPageLinks';
import { OnlineTrainingSection } from '../../../shared/ui/OnlineTrainingSection';
import { PublishedPageBlocks } from '../../../shared/ui/PublishedPageBlocks';
import { CardAntrenament } from '../../antrenament';
import { TrialTraining, usePublicTrialStare } from '../../trial';
import { EventCard } from './EventCard';
import { GroupBooking } from './GroupBooking';
import { GroupGallery } from './GroupGallery';
import { GroupHero } from './GroupHero';
import { SiteNav } from './SiteNav';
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

export function CommunityHome({ homepage }: { homepage: PublicHomepage }) {
  const query = usePublicQuery('group-home-settings', loadGroupHomeSettings, true, 60_000);
  const settings = query.data?.value.settings ?? groupDefaults;
  const blocks = homepage.pages?.group;
  const showRedesign = blocks === undefined;
  useEffect(() => {
    const previousTitle = document.title;
    document.title = META.title;
    return () => { if (document.title === META.title) document.title = previousTitle; };
  }, []);

  const online = homepage.pages?.online?.filter(block => block.visible) ?? [];

  return <div className={styles.home}>
    <header className={`${styles.frame} ${styles.header}`} id="home">
      <a className={styles.brand} href="/" aria-label="Run + Lift, acasă">R<b>+</b>L</a>
      <SiteNav homepage={homepage} programUrl={settings.programUrl} online={online.length > 0}
        aboutHref={showRedesign ? '#despre-noi' : '/despre-noi'} />
    </header>
    <main>
      {showRedesign ? <>
        <GroupHero heading={settings.heading} />
        <GroupBooking homepage={homepage} settings={settings} />
        <div className={styles.frame}><EventCard /></div>
        <section className={`${styles.frame} ${styles.about}`} id="despre-noi" aria-label="Despre noi">
          <p className={styles.intro}>{settings.intro}</p>
          <div className={styles.details}>
            <div><h2>Prima vizită</h2><p>{settings.visit}</p></div>
            <div><h2>Cum ne antrenăm</h2><p>{settings.approach}</p></div>
            <div><h2>Povestea noastră</h2><p>{settings.story}</p></div>
          </div>
        </section>
        {query.data && <GroupGallery crops={settings.crops} hiddenPhotos={settings.hiddenPhotos} />}
      </> : <div className={styles.frame}>
        <h1 className={comun.ascuns}>Antrenamente în grup în Chișinău</h1>
        <EventCard />
        <PublishedPageBlocks blocks={blocks} renderSystem={block => {
          if (block.kind === 'training-card') return <CardAntrenament label="Programul grupului" />;
          if (block.kind === 'trial') return <ModularFirstVisit />;
          if (block.kind === 'group-links') return <GroupPageLinks training />;
          return null;
        }} />
      </div>}
      <OnlineTrainingSection blocks={online} />
    </main>
    <footer className={`${styles.frame} ${styles.footer}`}><a href={INSTAGRAM_URL}>Run + Lift pe Instagram</a><a href="#home">Sus în pagină</a></footer>
  </div>;
}
