import { useId } from 'react';
import { PAGE_IMAGES, type EditorialBlock, type PageBlock } from '../content/sitePages';
import styles from './OnlineTrainingSection.module.css';

export function OnlineTrainingSection({ blocks, preview = false }: {
  blocks: readonly PageBlock[];
  preview?: boolean;
}) {
  const headingId = useId();
  const programs = blocks.filter((block): block is EditorialBlock => block.kind === 'cta' && block.visible);
  if (programs.length === 0) return null;

  return <section id={preview ? undefined : 'antrenamente-online'} className={styles.section} data-tema="public" aria-labelledby={headingId}>
    <div className={styles.intro}>
      <div className={styles.heading}>
        <h2 id={headingId}>Antrenamente online</h2>
        <p>Alege un program pe care îl poți urma pe cont propriu.</p>
      </div>
      <img src={PAGE_IMAGES.lift.src} alt={PAGE_IMAGES.lift.alt} loading="lazy" decoding="async" />
    </div>
    <ul className={styles.programs}>
      {programs.map(({ id, title, body, eyebrow: price, href }) => (
        <li key={id} className={styles.program}>
          <div>
            <h3>{title.trim() || 'Program nou'}</h3>
            {body.trim() && <p>{body}</p>}
          </div>
          <div className={styles.purchase}>
            {price.trim() && <strong>{price}</strong>}
            {preview
              ? <span className={styles.buy}>Cumpără programul</span>
              : <a className={styles.buy} href={href} aria-label={`Cumpără programul ${title}`}>Cumpără programul <span aria-hidden="true">↗</span></a>}
          </div>
        </li>
      ))}
    </ul>
  </section>;
}
