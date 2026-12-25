import { profilesEnabled } from '../../../shared/lib/memberAccess';
import { useEffect, useRef, useState } from 'react';
import { ArrowUpRightIcon } from '@phosphor-icons/react/ArrowUpRight';
import { ListIcon } from '@phosphor-icons/react/List';
import { PauseIcon } from '@phosphor-icons/react/Pause';
import { PlayIcon } from '@phosphor-icons/react/Play';
import { XIcon } from '@phosphor-icons/react/X';
import { META } from '../../../shared/content/meta';
import { groupDefaults, photoSource, type GroupSettings } from '../../../shared/content/groupHome';
import type { PublicHomepage } from '../../../shared/lib/homepagePublic';
import { INSTAGRAM_URL } from '../../../shared/lib/config';
import { momentComplet } from '../../../shared/lib/formatare';
import { loadGroupHomeSettings } from '../../../shared/lib/groupHomeSettings';
import { heroVideoSrc } from '../../../shared/lib/media';
import { useNow } from '../../../shared/lib/useNow';
import { usePublicQuery } from '../../../shared/lib/usePublicQuery';
import { Button } from '../../../shared/ui/Button';
import { GroupPageLinks } from '../../../shared/ui/GroupPageLinks';
import { OnlineTrainingSection } from '../../../shared/ui/OnlineTrainingSection';
import { PublishedPageBlocks } from '../../../shared/ui/PublishedPageBlocks';
import { CardAntrenament } from '../../antrenament';
import { trialLink, TrialTraining, usePublicTrialStare } from '../../trial';
import { EventCard } from './EventCard';
import { GiveawayLink } from './GiveawayLink';
import { GroupGallery, runningPhoto } from './GroupGallery';
import comun from '../../../shared/ui/Ascuns.module.css';
import styles from './CommunityHome.module.css';

const reducedMotion = '(prefers-reduced-motion: reduce)';

function GroupHero({ heading }: { heading: string }) {
  const video = useRef<HTMLVideoElement>(null);
  const [film, setFilm] = useState(() => !window.matchMedia(reducedMotion).matches);
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  const [source] = useState(heroVideoSrc);
  const brand = 'Run + Lift';
  const lead = heading.endsWith(brand) ? heading.slice(0, -brand.length).trim() : '';
  useEffect(() => {
    const preference = window.matchMedia(reducedMotion);
    const update = () => { if (preference.matches) setFilm(false); };
    preference.addEventListener('change', update);
    return () => preference.removeEventListener('change', update);
  }, []);
  return <section className={styles.hero} aria-labelledby="landing-title">
    <div className={`${styles.frame} ${styles.heroTitle}`}><h1 id="landing-title">{lead ? <>{lead} <span>{brand}</span></> : heading}</h1></div>
    <div className={styles.heroMedia}>
      <img className={styles.poster} src={photoSource(runningPhoto.id)} alt={runningPhoto.alt} fetchPriority="high" />
      {film && !failed && <video className={styles.film} ref={video} src={source} autoPlay muted loop playsInline preload="metadata"
        aria-hidden="true" onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onError={() => { setFailed(true); setPlaying(false); }} />}
      {!failed && <button type="button" className={`${styles.circle} ${styles.play}`} aria-label={film && playing ? 'Pune filmarea pe pauză' : 'Pornește filmarea'} onClick={() => {
        if (!film) setFilm(true);
        else if (video.current?.paused) void video.current.play().catch(() => {});
        else video.current?.pause();
      }}>{film && playing ? <PauseIcon weight="fill" aria-hidden="true" /> : <PlayIcon weight="fill" aria-hidden="true" />}</button>}
    </div>
  </section>;
}

function GroupBooking({ homepage, settings }: { homepage: PublicHomepage; settings: GroupSettings }) {
  const { config, gata, status } = usePublicTrialStare();
  const now = useNow(60_000);
  const session = config?.next_session;
  const upcoming = session && Date.parse(session.starts_at) > now ? session : null;
  const href = config && (upcoming || session === undefined) ? trialLink(config.bot_username) : null;
  const location = upcoming?.location || homepage.trainingLocation;
  return <section className={styles.booking} id="about" aria-label="Program și locație">
    <div className={`${styles.frame} ${styles.bookingRow}`}>
      {(settings.schedule || upcoming) && <div className={styles.fact}>
        {settings.schedule && <p><strong>{settings.schedule}</strong></p>}
        {upcoming && <p><span>Următorul antrenament</span>: <time dateTime={upcoming.starts_at}>{momentComplet(upcoming.starts_at)}</time></p>}
      </div>}
      {location && <address className={styles.fact}>
        <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(location)}`} target="_blank" rel="noopener noreferrer">{location}</a>
      </address>}
      <div className={styles.actions} id="prima-vizita">
        {href ? <Button className={styles.bookingButton} href={href}>Rezervă primul antrenament <ArrowUpRightIcon weight="bold" aria-hidden="true" /></Button>
          : gata && status !== 'pending' && (status === 'error'
            ? <Button className={styles.bookingButton} href="/despre-noi#prima-vizita">Verifică disponibilitatea <ArrowUpRightIcon weight="bold" aria-hidden="true" /></Button>
            : <p>Momentan nu sunt înscrieri deschise.</p>)}
        {profilesEnabled && <a className={styles.join} href="/cont?grup=1">Solicită acces în grup</a>}
      </div>
    </div>
  </section>;
}

function ModularFirstVisit() {
  const { config, status } = usePublicTrialStare();
  if (config) return <TrialTraining config={config} />;
  return <div className={styles.modularVisit}>
    <a href="/despre-noi#prima-vizita">Află cum poți veni prima dată</a>
    {status === 'error' && <p role="status">Programul antrenamentelor nu este disponibil momentan.</p>}
    {status === 'success' && <p role="status">Momentan nu sunt înscrieri deschise.</p>}
  </div>;
}

/**
 * Pe ecrane înguste linkurile stau sub butonul „Meniu"; contul rămâne la vedere.
 * Butonul e înaintea linkurilor în DOM, ca Tab să intre direct în meniul deschis.
 */
function SiteNav({ homepage, programUrl, aboutHref, online }: {
  homepage: PublicHomepage; programUrl: string; aboutHref: string; online: boolean;
}) {
  const [open, setOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  return <nav className={styles.nav} aria-label="Navigare principală" onKeyDown={event => {
    if (event.key === 'Escape' && open) { setOpen(false); toggle.current?.focus(); }
  }} onBlur={event => {
    // `null` = click în gol sau Safari, care nu focalizează linkul apăsat: închiderea ar anula click-ul.
    if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
  }}>
    <button ref={toggle} type="button" className={styles.menuToggle} aria-expanded={open} aria-controls="meniu-principal" onClick={() => setOpen(!open)}>
      {open ? <XIcon aria-hidden="true" /> : <ListIcon aria-hidden="true" />}Meniu
    </button>
    <div className={styles.links} id="meniu-principal" data-open={open || undefined} onClick={() => setOpen(false)}>
      <a href={aboutHref}>Despre noi</a>
      {programUrl && <a href={programUrl}>Program online</a>}
      {homepage.onlineProgram && <a href="/antrenamente-online">Program HYROX</a>}
      {online && <a href="#antrenamente-online">Antrenamente online</a>}
      {homepage.giveawayVisible && <GiveawayLink />}
    </div>
    {profilesEnabled && <a className={styles.account} href="/cont">Contul meu</a>}
  </nav>;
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
    <footer className={`${styles.frame} ${styles.footer}`}><a href={INSTAGRAM_URL}>Run + Lift pe Instagram</a><a href="/confidentialitate">Confidențialitate</a><a href="#home">Sus în pagină</a></footer>
  </div>;
}
