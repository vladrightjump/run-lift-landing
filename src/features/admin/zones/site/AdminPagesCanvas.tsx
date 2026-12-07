import { EditorialPageBlock } from '../../../../shared/ui/EditorialPageBlock';
import { isEditorialBlock, type PageBlock, type PageId } from '../../../../shared/content/sitePages';
import { useEventConfig } from '../../../../shared/lib/useEventConfig';
import styles from './AdminPagesTab.module.css';

export const SYSTEM_BLOCK_NAMES = {
  format: 'Formatul cursei',
  venue: 'Locație',
  registration: 'Înscriere',
  participants: 'Participanți',
  reels: 'Clipuri de antrenament',
} as const;

const PREVIEW_FAZA = {
  launch: ['Înainte de lansare', 'Numărătoare inversă', 'Anunță-mă la lansare'],
  waiting: ['Ne vedem curând', 'Următoarea ediție', 'Antrenament și prima vizită'],
  event: ['Ediția activă', 'Hero și meniul site-ului', 'Înscriere și prima vizită'],
} as const;

export function AdminPagesCanvas({ page, blocks, phone, selected, onSelect }: {
  page: PageId; blocks: PageBlock[]; phone: boolean; selected?: string; onSelect?: (id: string) => void;
}) {
  const event = useEventConfig();
  const [headline, detail, action] = PREVIEW_FAZA[page];
  const visible = blocks.filter(block => block.visible);
  return (
    <div className={styles.stage}>
      <div className={styles.device} data-device={phone ? 'phone' : 'desktop'} data-testid="pages-preview-device">
        <div className={styles.browserBar} aria-hidden="true"><i /><i /><i /><span>Runlift</span></div>
        <div className={styles.viewport}>
          <header className={styles.mockHero}>
            <span className={styles.mockBadge}>RUN <b>+</b> LIFT</span>
            <strong>{headline}</strong>
            <span>{detail} · {action}</span>
          </header>
          {visible.length === 0 && <p className={styles.blankCanvas}>Adaugă un bloc ca să începi.</p>}
          {visible.map(block => (
            <div key={block.id} className={styles.previewRow} data-selected={selected === block.id}>
              {isEditorialBlock(block) ? <EditorialPageBlock block={block} preview /> : (
                <div className={styles.systemPreview}>
                  <span>Din ediția curentă</span><strong>{SYSTEM_BLOCK_NAMES[block.kind]}</strong>
                  {block.kind === 'venue' && <span>{event.venue.name}</span>}
                </div>
              )}
              {onSelect && (
                <button type="button" className={styles.selectPreview} onClick={() => onSelect(block.id)}
                  aria-label={`Selectează ${isEditorialBlock(block) ? block.title || 'blocul editorial' : SYSTEM_BLOCK_NAMES[block.kind]}`} />
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
