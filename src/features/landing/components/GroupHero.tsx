import { useEffect, useRef, useState } from 'react';
import { PauseIcon } from '@phosphor-icons/react/Pause';
import { PlayIcon } from '@phosphor-icons/react/Play';
import { photoSource } from '../../../shared/content/groupHome';
import { heroVideoSrc } from '../../../shared/lib/media';
import { runningPhoto } from './GroupGallery';
import styles from './CommunityHome.module.css';

const reducedMotion = '(prefers-reduced-motion: reduce)';

export function GroupHero({ heading }: { heading: string }) {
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
