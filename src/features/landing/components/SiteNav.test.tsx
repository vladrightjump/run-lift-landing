import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { HOMEPAGE_IMPLICIT } from '../../../shared/lib/homepagePublic';
import { SiteNav } from './SiteNav';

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
