import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { HOMEPAGE_IMPLICIT } from '../../../shared/lib/homepagePublic';
import { SiteNav } from './SiteNav';

afterEach(() => { vi.unstubAllGlobals(); });

it('se strânge când derulezi și revine sus la lățimea întreagă', () => {
  render(<SiteNav homepage={HOMEPAGE_IMPLICIT} programUrl="" aboutHref="#despre-noi" online={false} />);
  const strans = () => screen.getByRole('banner').getAttribute('data-strans');
  const deruleaza = (y: number) => { vi.stubGlobal('scrollY', y); fireEvent.scroll(window); };
  expect(strans()).toBe('false');
  deruleaza(300);
  expect(strans()).toBe('true');
  deruleaza(0);
  expect(strans()).toBe('false');
});

it('o atingere în afara meniului deschis îl închide, una în el nu', () => {
  render(<><SiteNav homepage={HOMEPAGE_IMPLICIT} programUrl="" aboutHref="#despre-noi" online={false} /><p>Pagina</p></>);
  const meniu = screen.getByRole('button', { name: 'Meniu' });
  const deschis = () => meniu.getAttribute('aria-expanded');
  fireEvent.click(meniu);
  fireEvent.pointerDown(screen.getByRole('link', { name: 'Despre noi' }));
  expect(deschis()).toBe('true');
  fireEvent.pointerDown(screen.getByText('Pagina'));
  expect(deschis()).toBe('false');
});
