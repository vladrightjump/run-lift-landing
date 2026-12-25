import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { saptamana } from '../lib/saptamana';
import type { EvenimentPublic } from './useEveniment';
import { WeekTrack } from './WeekTrack';

const PROGRAM = 'Marți și joi, de la 06:10', BOT = 'https://t.me/ParkTrialBot?start=trial_home';
const acum = Date.parse('2026-12-25T11:30:00+02:00');
const eveniment: EvenimentPublic = {
  nume: 'Antrenament special', start: Date.parse('2026-12-26T11:00:00+02:00'), inCurs: false, inscriere: true,
  cand: 'Sâmbătă, 26 decembrie 2026, ora 11:00', loc: 'Teren Sportiv', harta: 'https://maps.example.com', detalii: ['Deschis oricui', 'Adu apă'],
};
const pista = (peste: Partial<EvenimentPublic> | null = {}, props: Partial<Parameters<typeof WeekTrack>[0]> = {}) => {
  const e = peste && { ...eveniment, ...peste };
  render(<WeekTrack eveniment={e} loc="Parcul Râșcani" programUrl="/antrenament" rezervare={BOT} {...props}
    zile={saptamana({ acum, program: PROGRAM, sesiune: { starts_at: '2026-12-29T04:10:00Z', location: 'Sala grupului' }, eveniment: e })} />);
  return within(screen.getByRole('group', { name: 'Alege ziua' }));
};
const titlu = () => screen.getByRole('heading', { level: 2 }).textContent;
const alergatorul = () => document.querySelector<SVGPathElement>('svg path:last-of-type')!.style.strokeDashoffset;

beforeEach(() => { vi.useFakeTimers({ now: acum }); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

it('pornește pe eveniment, cu detaliile lui, numărătoarea și înscrierea', () => {
  const zile = pista();
  expect(zile.getAllByRole('button')).toHaveLength(7);
  expect(zile.getByRole('button', { pressed: true }).getAttribute('aria-label')).toBe('Sâmbătă, 26 decembrie, ora 11:00');
  expect(titlu()).toBe('Antrenament special');
  expect(screen.getAllByRole('listitem').map((x) => x.textContent)).toEqual(eveniment.detalii);
  expect(screen.getByRole('link', { name: 'Teren Sportiv' }).getAttribute('href')).toBe(eveniment.harta);
  expect(screen.getByRole('link', { name: 'Înscrie-te la eveniment' }).getAttribute('href')).toBe('/inscriere');
  expect(screen.getByRole('timer').textContent).toBe('23:30:00');
  act(() => { vi.advanceTimersByTime(1000); });
  expect(screen.getByRole('timer').textContent).toBe('23:29:59');
});

it('ziua aleasă își aduce locul, butonul și numărătoarea', () => {
  const zile = pista();
  fireEvent.click(zile.getByRole('button', { name: /Marți/ }));
  expect([titlu(), screen.getByRole('timer').textContent]).toEqual(['Forță și cardio în grup', '3 zile 18 ore']);
  expect(screen.getByText('Sala grupului')).toBeTruthy();
  expect(screen.getByRole('link', { name: 'Rezervă primul antrenament' }).getAttribute('href')).toBe(BOT);

  fireEvent.click(zile.getByRole('button', { name: /Joi/ }));
  expect(screen.getByText('Parcul Râșcani')).toBeTruthy();

  fireEvent.click(zile.getByRole('button', { name: /Azi/ }));
  expect(titlu()).toBe('Zi fără antrenament în grup');
  expect(screen.getByText('Urmează sâmbătă, 11:00')).toBeTruthy();
  expect(screen.getByRole('link', { name: 'Vezi programul online' }).getAttribute('href')).toBe('/antrenament');
});

it('fără program online și fără rezervări nu rămân butoane care nu duc nicăieri', () => {
  const zile = pista(null, { programUrl: '', rezervare: null });
  expect(titlu()).toBe('Forță și cardio în grup');
  fireEvent.click(zile.getByRole('button', { name: /Azi/ }));
  expect(screen.queryByText(/programul online/)).toBeNull();
  expect(screen.queryByRole('link')).toBeNull();
});

it('după termen evenimentul rămâne, fără buton; în timpul lui nu se mai numără', () => {
  pista({ inscriere: false, inCurs: true });
  expect(screen.getByText('Înscrierile s-au închis.')).toBeTruthy();
  expect(screen.queryByRole('link', { name: /Înscrie-te/ })).toBeNull();
  expect(screen.queryByRole('timer')).toBeNull();
  expect(screen.getByText('Acum')).toBeTruthy();
});

it('alergătorul pornește din ziua de azi abia când pista ajunge pe ecran', () => {
  let anunta: (e: { isIntersecting: boolean }[]) => void = () => {};
  vi.stubGlobal('IntersectionObserver', class { constructor(f: typeof anunta) { anunta = f; } observe() {} disconnect() {} });
  pista();
  const start = alergatorul();
  act(() => anunta([{ isIntersecting: false }]));
  expect(alergatorul()).toBe(start);
  act(() => anunta([{ isIntersecting: true }]));
  expect(Number(alergatorul())).toBeLessThan(Number(start));
});
