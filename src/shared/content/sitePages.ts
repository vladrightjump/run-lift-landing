import { SECTION_KEYS, type SectionLayoutEntry } from './eventConfig';

export const SITE_PAGES = {
  group: { title: 'Acasă · Grup', href: '/?preview=group', summary: 'Pagina principală pentru grupul de antrenament.' },
  about: { title: 'Despre noi', href: '/despre-noi', summary: 'Povestea grupului, prima vizită și programul.' },
  training: { title: 'Antrenament', href: '/antrenament', summary: 'Antrenamentul săptămânii și programul public.' },
  online: { title: 'Antrenamente online', href: '/?preview=group#antrenamente-online', summary: 'Editează programele și publică vitrina pe pagina grupului.' },
  event: { title: 'Ediție activă', href: '/?preview=landing', summary: 'Landing-ul ediției și secțiunile sale.' },
  launch: { title: 'Înainte de lansare', href: '/?preview=soon', summary: 'Conținut sub ecranul de anunț.' },
  waiting: { title: 'Între ediții', href: '/?preview=next', summary: 'Pagina afișată între curse în modul Calendar curse.' },
} as const;
export type PageId = keyof typeof SITE_PAGES;
export const PAGE_IDS = Object.keys(SITE_PAGES) as PageId[];
export const HOMEPAGE_MODES = { community: 'Grupul de antrenament', race: 'Calendar curse' } as const;
export type HomepageMode = keyof typeof HOMEPAGE_MODES;

export const SYSTEM_PAGE_BLOCKS = {
  format: 'Formatul cursei',
  venue: 'Locație',
  registration: 'Înscriere',
  participants: 'Participanți',
  reels: 'Clipuri de antrenament',
  'training-card': 'Cardul antrenamentului',
  trial: 'Prima probă',
  'group-links': 'Linkuri către grup',
  'about-story': 'Povestea noastră',
  'about-values': 'Comunitatea',
  'about-session': 'Cum ne antrenăm',
  'about-visit': 'Prima vizită',
  'about-schedule': 'Program și hartă',
  'about-news': 'Noutăți',
  workout: 'Antrenamentul săptămânii',
  'workout-program': 'Selectorul de săptămâni',
} as const;

type SystemKind = keyof typeof SYSTEM_PAGE_BLOCKS;
export const PAGE_SYSTEM_KINDS: Record<PageId, readonly SystemKind[]> = {
  event: [...SECTION_KEYS, 'training-card'],
  launch: ['trial', 'training-card'],
  waiting: ['training-card', 'trial'],
  group: ['training-card', 'trial', 'group-links'],
  about: ['about-story', 'about-values', 'about-session', 'reels', 'about-visit', 'about-schedule', 'about-news', 'training-card'],
  training: ['workout', 'workout-program', 'trial', 'group-links'],
  online: [],
};

export const ABOUT_STORY = {
  title: 'Povestea noastră',
  body: 'La început eram trei prieteni. Ne întâlneam în parc, în Chișinău, ca să alergăm și să lucrăm la forță împreună.\n\nPe măsură ce ni s-au alăturat și alții, am legat prietenii la antrenament. Așa a crescut Run + Lift.',
};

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
export const BLOCK_TONES = { dark: 'Închis', light: 'Deschis', accent: 'Culoarea Run + Lift' } as const;
export const BLOCK_MOTIONS = { none: 'Fără animație', reveal: 'Apariție treptată', slide: 'Ridicare discretă' } as const;
export const PAGE_SECTION_MAX = 20;
export const PAGE_TEXT_LIMITS = { eyebrow: 60, title: 100, body: 700, label: 44, href: 300 } as const;

type Common = { id: string; visible: boolean };
export type AboutStoryBlock = Common & { kind: 'about-story'; title?: string; body?: string };
export type SystemPageBlock = (Common & { kind: Exclude<SystemKind, 'about-story'> }) | AboutStoryBlock;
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
export type PageDocument = {
  revision: number; draft: PageBlock[] | null; published: PageBlock[] | null; published_at: string | null;
  homepage_mode?: HomepageMode; trial_first?: boolean;
};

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
  if (kind === 'about-story') {
    const { title, body } = value;
    if ((title !== undefined && !isText(title, PAGE_TEXT_LIMITS.title)) ||
      (body !== undefined && !isText(body, PAGE_TEXT_LIMITS.body))) return null;
    return { id, kind, visible, ...(title !== undefined && { title }), ...(body !== undefined && { body }) };
  }
  if (member(SYSTEM_PAGE_BLOCKS, kind)) return { id, kind, visible };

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
    if (!block || ids.has(block.id) || (page === 'online' && block.kind !== 'cta')) return null;
    if (!isEditorialBlock(block)) {
      if ((page !== undefined && !PAGE_SYSTEM_KINDS[page].includes(block.kind)) || system.has(block.kind)) return null;
      system.add(block.kind);
    }
    ids.add(block.id);
    blocks.push(block);
  }
  return blocks;
}

export function initialPageBlocks(page: PageId, layout: SectionLayoutEntry[] = [], trialFirst = false): PageBlock[] {
  if (page === 'online') return [];
  if (page === 'event') return layout.map(({ key, visible }) => ({ id: key, kind: key, visible }));
  const kinds = PAGE_SYSTEM_KINDS[page];
  if (page === 'waiting') return (trialFirst ? [...kinds].reverse() : kinds).map(kind => ({ id: kind, kind, visible: true }));
  if (page === 'about') return kinds.filter(kind => kind !== 'training-card').map(kind => ({ id: kind, kind, visible: true }));
  if (page === 'training') return kinds.slice(0, 2).map(kind => ({ id: kind, kind, visible: true }));
  if (page === 'launch') return [{ id: 'trial', kind: 'trial', visible: true }];
  return [
    { ...newEditorialBlock('banner', 'group-intro'), eyebrow: 'RUN + LIFT · CHIȘINĂU', title: 'Alergăm și facem forță împreună',
      body: 'Vino să cunoști grupul la un antrenament. Poți începe în ritmul tău.',
      label: 'Cunoaște grupul', href: '/despre-noi', image: 'community' },
    ...kinds.map(kind => ({ id: kind, kind, visible: true as const })),
  ];
}

export function withLegacyPageBlocks(blocks: PageBlock[], page: 'waiting' | 'launch', trialFirst: boolean, other: PageBlock[] = []) {
  const used = new Set([...blocks, ...other].map(block => block.id));
  const defaults = initialPageBlocks(page, [], trialFirst);
  let prefix = 1;
  while (defaults.some(block => used.has(`native-${prefix}-${block.kind}`))) prefix += 1;
  return [...defaults.map(block => ({ ...block, id: `native-${prefix}-${block.kind}` })), ...blocks];
}

export const firstVisitHref = (about: readonly PageBlock[] | undefined): string =>
  !about || about.some(block => block.kind === 'about-visit' && block.visible) ? '/despre-noi#prima-vizita' : '/despre-noi';

export function newEditorialBlock(kind: EditorialKind, id: string = crypto.randomUUID()): EditorialBlock {
  return { id, kind, visible: true, title: '', body: '', eyebrow: '', label: '', href: '',
    image: kind === 'banner' ? 'hero' : kind === 'story' ? 'run' : null,
    variant: 'split', tone: 'dark', motion: 'none' };
}

export function blockPublishIssue(block: PageBlock, page?: PageId): string | null {
  if (!isEditorialBlock(block) || !block.visible) return null;
  if (!block.title.trim()) return 'Completează titlul.';
  if (page === 'online') {
    if (!block.eyebrow.trim()) return 'Completează prețul afișat.';
    if (!block.href.startsWith('https://') || !validPageHref(block.href)) return 'Introdu un link HTTPS de plată valid.';
    return null;
  }
  if (Boolean(block.label.trim()) !== Boolean(block.href.trim())) return 'Completează atât textul butonului, cât și linkul.';
  return null;
}
