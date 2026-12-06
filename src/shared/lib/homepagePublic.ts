import { blockPublishIssue, parsePageBlocks, type PageBlock, type PageId } from '../content/sitePages';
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
  pages?: Partial<Record<PageId, PageBlock[]>>;
};

export const HOMEPAGE_IMPLICIT: PublicHomepage = { trialFirst: false, trainingLocation: null, giveawayVisible: false };

/** Limita botului pentru loc (`problemeConfig`, `admin_sala_salveaza_config`). */
const LOC_MAX = 120;

function parsePages(data: unknown): PublicHomepage['pages'] {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return undefined;
  const raw = data as Record<string, unknown>;
  const pages: NonNullable<PublicHomepage['pages']> = {};
  for (const id of ['event', 'launch', 'waiting'] as const) {
    const blocks = parsePageBlocks(raw[id], id);
    if (blocks?.every(block => blockPublishIssue(block) === null)) pages[id] = blocks;
  }
  return Object.keys(pages).length > 0 ? pages : undefined;
}

export function parseHomepage(data: unknown): PublicHomepage {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return HOMEPAGE_IMPLICIT;
  const { trial_first, training_location, giveaway_visible, pages: rawPages } = data as Record<string, unknown>;
  const loc = typeof training_location === 'string' ? training_location.trim() : '';
  const pages = parsePages(rawPages);
  return {
    trialFirst: trial_first === true,
    trainingLocation: loc.length > 0 && loc.length <= LOC_MAX ? loc : null,
    giveawayVisible: giveaway_visible === true,
    ...(pages && { pages }),
  };
}

export async function loadPublicHomepage(signal?: AbortSignal): Promise<PublicHomepage> {
  return parseHomepage(await rpc<unknown>('public_homepage', {}, signal));
}
