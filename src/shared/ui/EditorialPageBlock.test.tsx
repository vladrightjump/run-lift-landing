import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { newEditorialBlock } from '../content/sitePages';
import { EditorialPageBlock } from './EditorialPageBlock';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it('redă un CTA sigur și păstrează linkul inactiv în previzualizare', () => {
  const block = { ...newEditorialBlock('cta', 'program'), title: 'Următorul pas',
    eyebrow: 'Antrenamente', body: 'Începe de aici.', label: 'Vezi programul', href: '/antrenament' };
  const view = render(<EditorialPageBlock block={block} />);
  expect(screen.getByRole('link', { name: 'Vezi programul' }).getAttribute('href')).toBe('/antrenament');
  expect(screen.getByText('Antrenamente')).toBeTruthy();
  expect(screen.getByText('Începe de aici.')).toBeTruthy();
  view.rerender(<EditorialPageBlock block={block} preview />);
  expect(screen.queryByRole('link')).toBeNull();
  expect(screen.getByText('Vezi programul')).toBeTruthy();
  view.rerender(<EditorialPageBlock block={{ ...block, href: '//example.com' }} />);
  expect(screen.queryByText('Vezi programul')).toBeNull();
});

it('tratează fotografia posterului ca decor și banda ca anunț fără imagine', () => {
  const block = { ...newEditorialBlock('banner', 'campanie'), title: 'O ediție nouă' };
  const view = render(<EditorialPageBlock block={block} />);
  expect(screen.getByRole('img', { name: /Sportivi în timpul/ }).getAttribute('src')).toBe('/landing/hero.webp');
  view.rerender(<EditorialPageBlock block={{ ...block, variant: 'poster' }} />);
  const poster = view.container.querySelector('img');
  expect(poster?.getAttribute('alt')).toBe('');
  view.rerender(<EditorialPageBlock block={{ ...block, variant: 'strip', title: '' }} preview />);
  expect(view.container.querySelector('img')).toBeNull();
  expect(screen.getByRole('heading', { name: 'Titlul blocului' })).toBeTruthy();
  view.rerender(<EditorialPageBlock block={{ ...newEditorialBlock('story', 'poveste'), title: 'Parcul' }} />);
  expect(screen.getByRole('img', { name: /Sportivi Run/ }).getAttribute('src')).toBe('/landing/run.webp');
});

it('declanșează animația la prima intrare și eliberează observatorul la demontare', () => {
  let onIntersect: IntersectionObserverCallback = vi.fn();
  const observe = vi.fn();
  const disconnect = vi.fn();
  const observer = { observe, disconnect } as unknown as IntersectionObserver;
  vi.stubGlobal('IntersectionObserver', class {
    observe = observe;
    disconnect = disconnect;
    constructor(callback: IntersectionObserverCallback) { onIntersect = callback; }
  });
  const block = { ...newEditorialBlock('copy', 'miscare'), title: 'Mișcare', motion: 'slide' as const };
  const view = render(<EditorialPageBlock block={block} />);
  const frame = view.container.querySelector('[data-motion]');
  expect(observe).toHaveBeenCalledWith(view.container.querySelector('section'));
  const intersect = (isIntersecting: boolean) => act(() => onIntersect([{ isIntersecting } as IntersectionObserverEntry], observer));
  intersect(false);
  expect(frame?.getAttribute('data-entered')).toBe('false');
  expect(disconnect).not.toHaveBeenCalled();
  intersect(true);
  expect(frame?.getAttribute('data-entered')).toBe('true');
  expect(disconnect).toHaveBeenCalledOnce();
  view.unmount();
  expect(disconnect).toHaveBeenCalledTimes(2);
});
