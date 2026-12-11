import { OnlineTrainingSection } from '../../../../shared/ui/OnlineTrainingSection';
import { EditorialPageBlock } from '../../../../shared/ui/EditorialPageBlock';
import { ABOUT_STORY, SYSTEM_PAGE_BLOCKS, isEditorialBlock, type PageBlock, type PageId } from '../../../../shared/content/sitePages';
import { useEventConfig } from '../../../../shared/lib/useEventConfig';
import styles from './AdminPagesTab.module.css';

const PREVIEW_FAZA = {
  online: ['Antrenamente online', '', ''],
  group: ['Run + Lift', 'Acasă · Grup', ''],
  about: ['Despre noi', 'Antetul și filmul grupului', ''],
  training: ['Antrenamentul săptămânii', 'Pagina programului', ''],
  launch: ['Înainte de lansare', 'Numărătoare inversă', 'Anunță-mă la lansare'],
  waiting: ['Ne vedem curând', 'Următoarea ediție', 'Antrenament și prima vizită'],
  event: ['Ediția activă', 'Hero și meniul site-ului', 'Înscriere și prima vizită'],
} as const;

export function AdminPagesCanvas({ page, blocks, phone, selected, onSelect }: {
  page: PageId; blocks: PageBlock[]; phone: boolean; selected?: string; onSelect?: (id: string) => void;
}) {
  const event = useEventConfig();
  const [headline, detail, action] = PREVIEW_FAZA[page];
  const online = page === 'online';
  const visible = blocks.filter(block => block.visible);
  return (
    <div className={styles.stage}>
      <div className={styles.device} data-device={phone ? 'phone' : 'desktop'} data-testid="pages-preview-device">
        <div className={styles.browserBar} aria-hidden="true"><i /><i /><i /><span>Runlift</span></div>
        <div className={styles.viewport}>
          {!online && <header className={styles.mockHero}>
            <span className={styles.mockBadge}>RUN <b>+</b> LIFT</span>
            <strong>{headline}</strong>
            <span>{action ? `${detail} · ${action}` : detail}</span>
          </header>}
          {visible.length === 0 && <p className={styles.blankCanvas}>{online ? 'Adaugă un program pentru a vedea vitrina.' : 'Adaugă un bloc ca să începi.'}</p>}
          {online ? <OnlineTrainingSection blocks={visible} preview /> : visible.map(block => (
            <div key={block.id} className={styles.previewRow} data-selected={selected === block.id}>
              {isEditorialBlock(block) ? <EditorialPageBlock block={block} preview /> : (
                <div className={styles.systemPreview}>
                  <span>{page === 'event' ? 'Din ediția curentă' : 'Secțiune a paginii'}</span>
                  <strong>{block.kind === 'about-story' ? block.title?.trim() || ABOUT_STORY.title : SYSTEM_PAGE_BLOCKS[block.kind]}</strong>
                  {block.kind === 'about-story' && <span>{block.body?.trim() || ABOUT_STORY.body}</span>}
                  {block.kind === 'venue' && <span>{event.venue.name}</span>}
                </div>
              )}
              {onSelect && (
                <button type="button" className={styles.selectPreview} onClick={() => onSelect(block.id)}
                  aria-label={`Selectează ${isEditorialBlock(block) ? block.title || 'blocul editorial' : SYSTEM_PAGE_BLOCKS[block.kind]}`} />
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
