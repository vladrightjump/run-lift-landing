import shared1 from '../../../shared/ui/PublicLayout.module.css';
import styles from './VenueSection.module.css';
import { useEditionStrings } from '../../../shared/lib/useEventConfig';
import { SectionHead } from '../../../shared/ui/SectionHead';

type Props = {
  /** Numărul afișat al secțiunii — se schimbă când ordinea secțiunilor se schimbă. */
  num?: string;
};

/**
 * Secțiunea „Locația": ora de start la scară mare pe o cutie albă, locul și
 * data dedesubt, harta alături.
 */
export const VenueSection = ({ num = '02' }: Props) => {
  const {
    EVENT_WHERE,
    EVENT_WHEN,
    EVENT_START_TIME,
    MAP_EMBED_SRC: MAP_SRC,
    MAP_DIRECTIONS_URL: DIRECTIONS_URL,
  } = useEditionStrings();

  return (
    <section className={shared1['e3-sec']} data-css={"e3-sec e3-venue"}>
      <div className={shared1['e3-wrap']} data-css={"e3-wrap"}>
        <SectionHead num={num}>Locația</SectionHead>
        <div className={styles['e3-venue-grid']} data-css={"e3-venue-grid"}>
          <div className={styles['e3-venue-info']} data-css={"e3-venue-info"} data-reveal>
            <span className={shared1['e3-label']} data-css={"e3-label"}>Start</span>
            <p className={shared1['e3-num'] + ' ' + styles['e3-venue-time']} data-css={"e3-num e3-venue-time"}>{EVENT_START_TIME}</p>
            <dl className={styles['e3-venue-list']} data-css={"e3-venue-list"}>
              <div className={styles['e3-venue-row']} data-css="e3-row e3-venue-row">
                <dt className={shared1['e3-label']} data-css={"e3-label"}>Unde</dt>
                <dd>{EVENT_WHERE}</dd>
              </div>
              <div className={styles['e3-venue-row']} data-css="e3-row e3-venue-row">
                <dt className={shared1['e3-label']} data-css={"e3-label"}>Când</dt>
                <dd>{EVENT_WHEN}</dd>
              </div>
            </dl>
            <p className={styles['e3-venue-note']} data-css={"e3-venue-note"}>
              Vino cu 30 de minute înainte pentru check-in și încălzire. Hidratare la fața locului.
            </p>
          </div>
          <div className={styles['e3-venue-map']} data-css={"e3-venue-map"} data-reveal>
            <iframe
              title={`${EVENT_WHERE}: hartă`}
              loading="lazy"
              referrerPolicy="no-referrer-when-downgrade"
              allowFullScreen
              src={MAP_SRC}
            />
            <a className={styles['e3-arrow-link']} data-css="e3-arrow-link" href={DIRECTIONS_URL} target="_blank" rel="noopener noreferrer">
              <span aria-hidden="true">↗</span> Deschide în Google Maps
            </a>
          </div>
        </div>
      </div>
    </section>
  );
};
