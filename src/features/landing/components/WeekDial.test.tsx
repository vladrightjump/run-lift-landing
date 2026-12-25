import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { saptamana } from '../lib/saptamana';
import type { EvenimentPublic } from './useEveniment';
import { WeekDial } from './WeekDial';

const PROGRAM = 'Marți și joi, de la 06:10';
const acum = Date.parse('2026-12-25T11:30:00+02:00');
const eveniment: EvenimentPublic = {
  nume: 'Antrenament special', start: Date.parse('2026-12-26T11:00:00+02:00'), inCurs: false, inscriere: true,
  cand: 'Sâmbătă, 26 decembrie 2026, ora 11:00', loc: 'Teren Sportiv', harta: 'https://maps.example.com',
};
const cadran = (peste: Partial<EvenimentPublic> | null = {}) => {
  const e = peste && { ...eveniment, ...peste };
  render(<WeekDial acum={acum} program={PROGRAM} eveniment={e}
    zile={saptamana({ acum, program: PROGRAM, sesiune: { starts_at: '2026-12-29T04:10:00Z', location: 'Sala grupului' }, eveniment: e })} />);
  return screen.getByRole('slider', { name: 'Ziua de pe cadran' });
};
const titlu = () => screen.getByRole('heading', { level: 2 }).textContent;

beforeEach(() => { vi.stubGlobal('matchMedia', () => ({ matches: true })); });
afterEach(() => { vi.unstubAllGlobals(); });

it('pornește pe eveniment și duce la înscriere', () => {
  expect(cadran().getAttribute('aria-valuetext')).toBe('Sâmbătă, 26 decembrie, ora 11:00');
  expect(titlu()).toBe('Antrenament special');
  expect(screen.getByRole('link', { name: 'Teren Sportiv' }).getAttribute('href')).toBe(eveniment.harta);
  expect(screen.getByRole('link', { name: /Înscrie-te la eveniment/ }).getAttribute('href')).toBe('/inscriere');
});

it('ziua se alege din săgeți, din butoane și de pe inel', () => {
  const lupa = cadran();
  fireEvent.change(lupa, { target: { value: '0' } });
  expect(titlu()).toBe('Azi nu e antrenament');
  expect(screen.queryByRole('link')).toBeNull();

  const urmeaza = within(screen.getByRole('group', { name: 'Ce urmează' }));
  expect(urmeaza.getAllByRole('button').map((b) => b.textContent)).toEqual(['11:00Sâmbătă, 26 dec', '06:10Marți, 29 dec', '06:10Joi, 31 dec']);
  fireEvent.click(urmeaza.getByRole('button', { name: /Marți/ }));
  expect(urmeaza.getByRole('button', { pressed: true }).textContent).toBe('06:10Marți, 29 dec');
  expect(screen.getByText('Sala grupului')).toBeTruthy();

  const fata = lupa.parentElement!;
  fata.getBoundingClientRect = () => ({ left: 0, top: 0, width: 200, height: 200 }) as DOMRect;
  fireEvent.click(fata, { clientX: 60, clientY: 20 });
  expect(titlu()).toBe('Antrenament în grup');
  // În mijloc stă ora, nu o zi.
  fireEvent.click(fata, { clientX: 100, clientY: 90 });
  expect(titlu()).toBe('Antrenament în grup');
});

it('fără eveniment pornește pe următorul antrenament', () => {
  cadran(null);
  expect(titlu()).toBe('Următorul antrenament');
  expect(screen.queryByText('eveniment')).toBeNull();
});

it('după termen evenimentul rămâne, fără buton', () => {
  cadran({ inscriere: false });
  expect(screen.getByText('Înscrierile s-au închis.')).toBeTruthy();
  expect(screen.queryByRole('link', { name: /Înscrie-te/ })).toBeNull();
});
