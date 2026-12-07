import { parsePageBlocks, type PageBlock, type PageDocument, type PageId } from '../../../../shared/content/sitePages';
import { rpc } from '../../../../shared/lib/rpc';

function readDocument(page: PageId, value: unknown): PageDocument {
  if (!value || typeof value !== 'object') throw new Error('page_response_invalid');
  const row = value as Record<string, unknown>;
  const draft = parsePageBlocks(row.draft, page);
  const published = parsePageBlocks(row.published, page);
  if (typeof row.revision !== 'number' || !Number.isSafeInteger(row.revision) || row.revision < 0 ||
    (!draft && row.draft !== null) || (!published && row.published !== null) ||
    (row.published_at !== null && typeof row.published_at !== 'string')) throw new Error('page_response_invalid');
  return { revision: row.revision, draft, published, published_at: row.published_at };
}

export async function loadSitePage(token: string, page: PageId, signal?: AbortSignal): Promise<PageDocument> {
  return readDocument(page, await rpc<unknown>('admin_read_site_page', { p_token: token, p_page: page }, signal));
}

export async function writeSitePage(token: string, page: PageId, revision: number, blocks: PageBlock[], publish: boolean) {
  return readDocument(page, await rpc<unknown>('admin_write_site_page', {
    p_token: token, p_page: page, p_revision: revision, p_blocks: blocks, p_publish: publish,
  }));
}
