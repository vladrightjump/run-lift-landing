import { expect, it } from 'vitest';
import { blockPublishIssue, initialPageBlocks, newEditorialBlock, PAGE_SECTION_MAX, parsePageBlocks, validPageHref } from './sitePages';

it.each(['', '/', '/antrenament?data=2026-12-06#orar', 'https://runlift.md', 'https://runlift.md/runs#orar'])(
  'acceptă destinația %j', (href) => expect(validPageHref(href)).toBe(true),
);

it.each(['//example.com', 'http://example.com', 'https://a@example.com', 'https://example.com/a b', '/%2fexample.com',
  '/%5cexample.com', '/%20test', '/%09test', '/%7ftest', '/\\example.com', 'javascript:alert(1)'])(
  'respinge destinația %j', (href) => expect(validPageHref(href)).toBe(false),
);

it('respinge configurațiile corupte și păstrează paginile publicate intenționat goale', () => {
  const banner = newEditorialBlock('banner', 'test');
  const layout = [{ id: 'f', kind: 'format', visible: true }];
  expect(parsePageBlocks(null, 'event')).toBeNull();
  expect(parsePageBlocks(Array(PAGE_SECTION_MAX + 1).fill(banner), 'event')).toBeNull();
  expect(parsePageBlocks([{ ...banner, id: 'bad/id' }])).toBeNull();
  expect(parsePageBlocks([{ ...banner, visible: 1 }])).toBeNull();
  expect(parsePageBlocks([{ ...banner, kind: 'unknown' }])).toBeNull();
  expect(parsePageBlocks([{ ...banner, image: 'missing' }])).toBeNull();
  expect(parsePageBlocks([{ ...banner, variant: 'missing' }])).toBeNull();
  expect(parsePageBlocks([{ ...banner, tone: 'missing' }])).toBeNull();
  expect(parsePageBlocks([{ ...banner, motion: 'missing' }])).toBeNull();
  expect(parsePageBlocks([{ ...banner, eyebrow: 'e'.repeat(61) }])).toBeNull();
  expect(parsePageBlocks([{ ...banner, title: 't'.repeat(101) }])).toBeNull();
  expect(parsePageBlocks([{ ...banner, body: 'b'.repeat(701) }])).toBeNull();
  expect(parsePageBlocks([{ ...banner, label: 'l'.repeat(45) }])).toBeNull();
  expect(parsePageBlocks([{ ...banner, href: '/' + 'x'.repeat(300) }])).toBeNull();
  expect(parsePageBlocks([banner, { ...banner }])).toBeNull();
  expect(parsePageBlocks([...layout, { ...layout[0], id: 'alt' }], 'event')).toBeNull();
  expect(parsePageBlocks(layout, 'launch')).toBeNull();
  expect(parsePageBlocks(layout, 'event')).toEqual(layout);
  expect(parsePageBlocks([], 'waiting')).toEqual([]);
  expect(initialPageBlocks('waiting').map(block => block.kind)).toEqual(['training-card', 'trial']);
  expect(initialPageBlocks('waiting', [], true).map(block => block.kind)).toEqual(['trial', 'training-card']);
});

it('validează titlul și perechea de câmpuri CTA doar pentru blocul editorial vizibil', () => {
  const block = newEditorialBlock('copy', 'copie');
  expect(blockPublishIssue({ ...block, title: ' ' })).toBe('Completează titlul.');
  expect(blockPublishIssue({ ...block, visible: false })).toBeNull();
  expect(blockPublishIssue({ ...block, title: 'Anunț', href: '/antrenament' })).toMatch(/textul butonului/);
  expect(blockPublishIssue({ ...block, title: 'Anunț', label: 'Program' })).toMatch(/textul butonului/);
  expect(blockPublishIssue({ ...block, title: 'Anunț', label: 'Program', href: '/antrenament' })).toBeNull();
});
