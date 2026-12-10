import { readGroupSettings, type GroupSettings } from '../../../../shared/content/groupHome';
import { parsePageBlocks, withLegacyPageBlocks, type HomepageMode, type PageBlock, type PageDocument, type PageId } from '../../../../shared/content/sitePages';
import { rpc } from '../../../../shared/lib/rpc';

function readDocument(page: PageId, value: unknown): PageDocument {
  if (!value || typeof value !== 'object') throw new Error('page_response_invalid');
  const row = value as Record<string, unknown>;
  const draft = parsePageBlocks(row.draft, page);
  const published = parsePageBlocks(row.published, page);
  if (typeof row.revision !== 'number' || !Number.isSafeInteger(row.revision) || row.revision < 0 ||
    (!draft && row.draft !== null) || (!published && row.published !== null) ||
    (row.published_at !== null && typeof row.published_at !== 'string')) throw new Error('page_response_invalid');
  return {
    revision: row.revision, published_at: row.published_at,
    draft: draft && row.legacy_draft === true && (page === 'launch' || page === 'waiting')
      ? withLegacyPageBlocks(draft, page, row.trial_first === true, published ?? []) : draft,
    published: published && row.legacy_published === true && (page === 'launch' || page === 'waiting')
      ? withLegacyPageBlocks(published, page, row.trial_first === true, draft ?? []) : published,
    ...(row.homepage_mode === 'community' || row.homepage_mode === 'race' ? { homepage_mode: row.homepage_mode } : {}),
    ...(typeof row.trial_first === 'boolean' ? { trial_first: row.trial_first } : {}),
  };
}

export async function loadSitePage(token: string, page: PageId, signal?: AbortSignal): Promise<PageDocument> {
  return readDocument(page, await rpc<unknown>('admin_read_site_page', { p_token: token, p_page: page }, signal));
}

export async function writeSitePage(token: string, page: PageId, revision: number, blocks: PageBlock[], publish: boolean) {
  return readDocument(page, await rpc<unknown>('admin_write_site_page', {
    p_token: token, p_page: page, p_revision: revision, p_blocks: blocks, p_publish: publish, p_modular: true,
  }));
}

export function setHomepageMode(token: string, mode: HomepageMode) {
  return rpc<void>('admin_set_homepage_mode', { p_token: token, p_mode: mode });
}

export async function saveGroupHomeSettings(token: string, revision: number, settings: GroupSettings) {
  return readGroupSettings(await rpc<unknown>('admin_set_group_home_settings', {
    p_token: token, p_revision: revision, p_settings: settings,
  }));
}
