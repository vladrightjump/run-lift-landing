import { SECTION_KEYS, type SectionKey, type SectionLayoutEntry } from './eventConfig';

export const SITE_PAGES = {
  event: { title: 'Ediție activă', href: '/?preview=landing', summary: 'Landing-ul ediției și secțiunile sale.' },
  launch: { title: 'Înainte de lansare', href: '/?preview=soon', summary: 'Conținut sub ecranul de anunț.' },
  waiting: { title: 'Între ediții', href: '/?preview=next', summary: 'Conținut sub următorul antrenament.' },
} as const;
export type PageId = keyof typeof SITE_PAGES;

export const PAGE_IMAGES = {
  run: { src: '/landing/run.webp', title: 'Alergare', alt: 'Sportivi Run + Lift în alergare' },
  lift: { src: '/landing/lift.webp', title: 'Forță', alt: 'Antrenament de forță la Run + Lift' },
  community: { src: '/landing/repeat.webp', title: 'Comunitate', alt: 'Participanți la antrenamentul Run + Lift' },
  hero: { src: '/landing/hero.webp', title: 'Ediția Run + Lift', alt: 'Sportivi în timpul unui eveniment Run + Lift' },
} as const;

export const EDITORIAL_KINDS = {
  banner: 'Banner',
  copy: 'Text',
  story: 'Imagine și text',
  cta: 'Îndemn la acțiune',
} as const;
export const BANNER_VARIANTS = { strip: 'Bandă de anunț', split: 'Imagine alăturată', poster: 'Afiș pe imagine' } as const;
export const BLOCK_TONES = { dark: 'Închis', light: 'Deschis', accent: 'Verde Runlift' } as const;
export const BLOCK_MOTIONS = { none: 'Fără animație', reveal: 'Apariție treptată', slide: 'Ridicare discretă' } as const;
export const PAGE_SECTION_MAX = 16;
export const PAGE_TEXT_LIMITS = { eyebrow: 60, title: 100, body: 700, label: 44, href: 300 } as const;

type Common = { id: string; visible: boolean };
type SystemPageBlock = Common & { kind: SectionKey };
export type EditorialKind = keyof typeof EDITORIAL_KINDS;
export type EditorialBlock = Common & {
  kind: EditorialKind;
  eyebrow: string;
  title: string;
  body: string;
  label: string;
  href: string;
  image: keyof typeof PAGE_IMAGES | null;
  variant: keyof typeof BANNER_VARIANTS;
  tone: keyof typeof BLOCK_TONES;
  motion: keyof typeof BLOCK_MOTIONS;
};
export type PageBlock = SystemPageBlock | EditorialBlock;
export type PageDocument = { revision: number; draft: PageBlock[] | null; published: PageBlock[] | null; published_at: string | null };

export const isEditorialBlock = (block: PageBlock): block is EditorialBlock => Object.hasOwn(EDITORIAL_KINDS, block.kind);

const LOCAL_HREF = /^\/(?:[A-Za-z0-9_~.%?&#=+-][A-Za-z0-9_~.%/?&#=+-]*)?$/;
const HTTPS_HREF = /^https:\/\/[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)+(?:[/?#][A-Za-z0-9_~.!$&'()*+,;=:@%/?#-]*)?$/;
const ENCODED_UNSAFE = /%0[\da-f]|%1[\da-f]|%20|%5c|%7f|^\/[^/?#]*%2f/i;
export function validPageHref(href: string): boolean {
  return href === '' || (!/[\s\\]/.test(href) && !ENCODED_UNSAFE.test(href) && (LOCAL_HREF.test(href) || HTTPS_HREF.test(href)));
}

const member = <T extends object>(obj: T, key: unknown): key is keyof T => typeof key === 'string' && Object.hasOwn(obj, key);
const isRecord = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value);
const isText = (value: unknown, limit: number): value is string => typeof value === 'string' && [...value].length <= limit;

function parsePageBlock(value: unknown): PageBlock | null {
  if (!isRecord(value) || typeof value.id !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(value.id) || typeof value.visible !== 'boolean') return null;
  const { id, visible, kind } = value;
  const section = SECTION_KEYS.find(key => key === kind);
  if (section) return { id, kind: section, visible };

  const { eyebrow, title, body, label, href, image, variant, tone, motion } = value;
  if (!member(EDITORIAL_KINDS, kind) || (image !== null && !member(PAGE_IMAGES, image)) ||
    !member(BANNER_VARIANTS, variant) || !member(BLOCK_TONES, tone) || !member(BLOCK_MOTIONS, motion) ||
    !isText(eyebrow, PAGE_TEXT_LIMITS.eyebrow) || !isText(title, PAGE_TEXT_LIMITS.title) ||
    !isText(body, PAGE_TEXT_LIMITS.body) || !isText(label, PAGE_TEXT_LIMITS.label) ||
    !isText(href, PAGE_TEXT_LIMITS.href) || !validPageHref(href)) return null;
  return { id, visible, kind, eyebrow, title, body, label, href, image, variant, tone, motion };
}

export function parsePageBlocks(input: unknown, page?: PageId): PageBlock[] | null {
  if (!Array.isArray(input) || input.length > PAGE_SECTION_MAX) return null;
  const blocks: PageBlock[] = [];
  const ids = new Set<string>();
  const system = new Set<string>();
  for (const value of input) {
    const block = parsePageBlock(value);
    if (!block || ids.has(block.id)) return null;
    if (!isEditorialBlock(block)) {
      if ((page !== undefined && page !== 'event') || system.has(block.kind)) return null;
      system.add(block.kind);
    }
    ids.add(block.id);
    blocks.push(block);
  }
  return blocks;
}

export function initialPageBlocks(page: PageId, layout: SectionLayoutEntry[]): PageBlock[] {
  return page === 'event' ? layout.map(({ key, visible }) => ({ id: key, kind: key, visible })) : [];
}

export function newEditorialBlock(kind: EditorialKind, id: string = crypto.randomUUID()): EditorialBlock {
  return { id, kind, visible: true, title: '', body: '', eyebrow: '', label: '', href: '',
    image: kind === 'banner' ? 'hero' : kind === 'story' ? 'run' : null,
    variant: 'split', tone: 'dark', motion: 'none' };
}

export function blockPublishIssue(block: PageBlock): string | null {
  if (!isEditorialBlock(block) || !block.visible) return null;
  if (!block.title.trim()) return 'Completează titlul.';
  if (Boolean(block.label.trim()) !== Boolean(block.href.trim())) return 'Completează atât textul butonului, cât și linkul.';
  return null;
}
