import { useEffect } from 'react';
import { initialPageBlocks } from '../../../shared/content/sitePages';
import type { PublicHomepage } from '../../../shared/lib/homepagePublic';
import { INSTAGRAM_HANDLE, INSTAGRAM_URL } from '../../../shared/lib/config';
import { GroupPageLinks } from '../../../shared/ui/GroupPageLinks';
import { PublishedPageBlocks } from '../../../shared/ui/PublishedPageBlocks';
import { CardAntrenament } from '../../antrenament';
import { TrialTraining, usePublicTrialStare } from '../../trial';
import { GiveawayLink } from './GiveawayLink';
import styles from './CommunityHome.module.css';

const initialBlocks = initialPageBlocks('group');
const groupTitle = 'Run + Lift · Antrenamente în grup în Chișinău';
const trialMessage = {
  pending: 'Verificăm programul probelor…',
  error: 'Programul probelor nu este disponibil momentan.',
  success: 'Înscrierile la prima probă sunt momentan închise.',
};

function FirstSession() {
  const { config, gata, status } = usePublicTrialStare();
  return config ? <TrialTraining config={config} /> : <div className={styles.firstVisit}>
    <a href="/despre-noi">Află cum poți veni prima dată</a>
    {gata && <p role="status">{trialMessage[status]}</p>}
  </div>;
}

export function CommunityHome({ homepage }: { homepage: PublicHomepage }) {
  useEffect(() => {
    const previousTitle = document.title;
    document.title = groupTitle;
    return () => { if (document.title === groupTitle) document.title = previousTitle; };
  }, []);

  return <div className={styles.home}>
    <header className={styles.header}>
      <a className={styles.brand} href="/" aria-label="Run + Lift, acasă">RUN <b>+</b> LIFT</a>
      <nav aria-label="Navigare principală">
        <a href="/despre-noi">Despre noi</a>
        <a href="/antrenament">Antrenament</a>
        {homepage.giveawayVisible && <GiveawayLink />}
      </nav>
    </header>
    <main className={styles.main}>
      <h1 className={styles.visuallyHidden}>Antrenamente în grup în Chișinău</h1>
      <PublishedPageBlocks blocks={homepage.pages?.group ?? initialBlocks} renderSystem={block => {
        switch (block.kind) {
          case 'training-card': return <div className={styles.workout}><CardAntrenament label="Programul grupului" /></div>;
          case 'trial': return <FirstSession />;
          case 'group-links': return <GroupPageLinks training />;
          default: return null;
        }
      }} />
    </main>
    <footer className={styles.footer}>
      <span>Run + Lift · Chișinău</span>
      <a href={INSTAGRAM_URL} target="_blank" rel="noopener noreferrer">Instagram {INSTAGRAM_HANDLE}</a>
    </footer>
  </div>;
}
