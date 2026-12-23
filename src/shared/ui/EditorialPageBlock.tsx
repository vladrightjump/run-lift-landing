import { useEffect, useRef, useState } from 'react';
import { PAGE_IMAGES, validPageHref, type EditorialBlock } from '../content/sitePages';
import styles from './EditorialPageBlock.module.css';

export function EditorialPageBlock({ block, preview = false }: { block: EditorialBlock; preview?: boolean }) {
  const root = useRef<HTMLElement>(null);
  const [entered, setEntered] = useState(false);
  useEffect(() => {
    if (preview || block.motion === 'none' || !root.current || typeof IntersectionObserver !== 'function') return;
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      setEntered(true);
      observer.disconnect();
    }, { threshold: 0.12 });
    observer.observe(root.current);
    return () => observer.disconnect();
  }, [block.motion, preview]);

  const layout = block.kind === 'banner' ? block.variant : block.kind === 'story' ? 'split' : block.kind;
  const picture = block.image && (layout === 'poster' || layout === 'split') ? PAGE_IMAGES[block.image] : null;
  const action = block.label.trim() && block.href && validPageHref(block.href);

  return (
    <section ref={root} className={styles.container} data-tema="public" data-page-block={block.kind} data-page-block-id={block.id}>
      <div className={styles.frame} data-layout={layout} data-tone={block.tone}
        data-has-image={picture ? 'true' : undefined} data-motion={block.motion} data-entered={entered || preview}>
        <div className={styles.copy}>
          {block.eyebrow.trim() && <p className={styles.eyebrow}>{block.eyebrow}</p>}
          <h2>{block.title.trim() || (preview ? 'Titlul blocului' : '')}</h2>
          {block.body.trim() && <p className={styles.body}>{block.body}</p>}
          {action && (preview ? <span className={styles.action}>{block.label}<span aria-hidden="true">↗</span></span>
            : <a className={styles.action} href={block.href}>{block.label}<span aria-hidden="true">↗</span></a>)}
        </div>
        {picture && <img className={styles.image} src={picture.src} alt={layout === 'poster' ? '' : picture.alt}
          loading="lazy" decoding="async" width={1280} height={840} />}
      </div>
    </section>
  );
}
