import { expect, it } from 'vitest';
import { validPageHref } from './groupHome';

it.each(['', '/', '/antrenament?data=2026-12-06#orar', 'https://runlift.md', 'https://runlift.md/runs#orar'])(
  'acceptă destinația %j', (href) => expect(validPageHref(href)).toBe(true),
);

it.each(['//example.com', 'http://example.com', 'https://a@example.com', 'https://example.com/a b', '/%2fexample.com',
  '/%5cexample.com', '/%20test', '/%09test', '/%7ftest', '/\\example.com', 'javascript:alert(1)'])(
  'respinge destinația %j', (href) => expect(validPageHref(href)).toBe(false),
);
