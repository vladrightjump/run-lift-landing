import { blockPublishIssue, PAGE_IDS, parsePageBlocks, withLegacyPageBlocks, type HomepageMode, type PageBlock, type PageId } from '../content/sitePages';
import { rpc } from './rpc';

/**
 * Ce citește site-ul din `public_homepage()`: ordinea blocurilor de pe ecranul
 * dintre ediții, butonul pentru giveaway, locul antrenamentelor și paginile publicate.
 *
 * Orice răspuns ciudat cade pe implicit — antrenamentul primul, iar locul `null`
 * (pagina folosește atunci locul din cod). Sunt decor, deci nu au voie să strice
 * o pagină.
 */
export type PublicHomepage = {
  trialFirst: boolean;
  trainingLocation: string | null;
  giveawayVisible: boolean;
  homepageMode?: HomepageMode;
  onlineProgram?: true;
  waitingOrderManaged?: boolean;
  pages?: Partial<Record<PageId, PageBlock[]>>;
};

export const HOMEPAGE_IMPLICIT: PublicHomepage = { trialFirst: false, trainingLocation: null, giveawayVisible: false };

/** Limita botului pentru loc (`problemeConfig`, `admin_sala_salveaza_config`). */
const LOC_MAX = 120;

function parsePages(data: unknown): PublicHomepage['pages'] {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return undefined;
  const raw = data as Record<string, unknown>;
  const pages: NonNullable<PublicHomepage['pages']> = {};
  for (const id of PAGE_IDS) {
    const blocks = parsePageBlocks(raw[id], id);
    if (blocks?.every(block => blockPublishIssue(block, id) === null)) pages[id] = blocks;
  }
  return Object.keys(pages).length > 0 ? pages : undefined;
}

export function parseHomepage(data: unknown): PublicHomepage {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return HOMEPAGE_IMPLICIT;
  const { trial_first, training_location, giveaway_visible, homepage_mode, online_program, pages: rawPages, pages_v2, legacy_pages } = data as Record<string, unknown>;
  const loc = typeof training_location === 'string' ? training_location.trim() : '';
  const old = parsePages(rawPages);
  const modular = parsePages(pages_v2);
  const pages = old || modular ? { ...old, ...modular } : undefined;
  const legacy = Array.isArray(legacy_pages) ? legacy_pages : [];
  for (const id of ['waiting', 'launch'] as const) {
    const blocks = pages?.[id];
    if (pages && blocks && legacy.includes(id)) pages[id] = withLegacyPageBlocks(blocks, id, trial_first === true);
  }
  return {
    trialFirst: trial_first === true,
    trainingLocation: loc.length > 0 && loc.length <= LOC_MAX ? loc : null,
    giveawayVisible: giveaway_visible === true,
    ...(homepage_mode === 'community' || homepage_mode === 'race' ? { homepageMode: homepage_mode } : {}),
    ...(online_program === true && { onlineProgram: true as const }),
    ...(pages?.waiting && !legacy.includes('waiting') ? { waitingOrderManaged: true } : {}),
    ...(pages && { pages }),
  };
}

export async function loadPublicHomepage(signal?: AbortSignal): Promise<PublicHomepage> {
  return parseHomepage(await rpc<unknown>('public_homepage', {}, signal));
}
