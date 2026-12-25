import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { raspunde } from '../../../../tests/support/linkEmail';
import { SNAPSHOT_CONFIG } from '../../../shared/content/eventConfig';
import { groupDefaults, type GroupSettings } from '../../../shared/content/groupHome';
import { HOMEPAGE_IMPLICIT } from '../../../shared/lib/homepagePublic';
import { EventConfigProvider } from '../../../shared/lib/useEventConfig';
import { GroupHome } from './GroupHome';

type Sesiune = { starts_at: string; location: string } | null;
const acasa = async (peste: { start?: string; settings?: Partial<GroupSettings>; sesiune?: Sesiune; anuntat?: boolean; stare?: 'error' } = {}) => {
  const start = peste.start ?? '2026-12-26T11:00:00';
  const sesiune = peste.sesiune === undefined ? { starts_at: '2026-12-29T04:10:00Z', location: 'Sala grupului' } : peste.sesiune;
  raspunde('public_trial_config', { body: { enabled: true, bot_username: 'ParkTrialBot', next_session: sesiune } });
  render(<EventConfigProvider override={{ ...SNAPSHOT_CONFIG, eventName: 'Antrenament special', tz: '+02:00', start, registrationDeadline: start, launchAt: peste.anuntat === false ? '2027-01-01T10:00:00' : '2026-12-01T10:00:00', showComingSoon: peste.anuntat === false }}>
    <GroupHome homepage={HOMEPAGE_IMPLICIT} settings={{ ...groupDefaults, ...peste.settings }} stare={peste.stare ?? 'success'} />
  </EventConfigProvider>);
  if (sesiune) await screen.findAllByRole('link', { name: /Rezervă primul antrenament/ });
  else await screen.findByText('Momentan nu sunt înscrieri deschise.');
};
const pista = () => screen.queryByRole('group', { name: 'Alege ziua' });
const aleasa = () => within(pista()!).getByRole('button', { pressed: true }).getAttribute('aria-label');

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: Date.parse('2026-12-25T11:30:00+02:00') });
  vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

it('evenimentul din următoarele șapte zile stă pe pistă, nu și pe card', async () => {
  await acasa();
  expect(aleasa()).toBe('Sâmbătă, 26 decembrie, ora 11:00');
  expect(screen.getAllByRole('heading', { name: 'Antrenament special' })).toHaveLength(1);
  // Antrenamentul se vede pe pistă, deci cardul de rezervare nu îl mai repetă.
  expect(screen.queryByText('Următorul antrenament')).toBeNull();
});

it('un eveniment mai îndepărtat rămâne pe cardul lui, iar pista arată antrenamentele', async () => {
  await acasa({ start: '2027-02-06T11:00:00' });
  expect(aleasa()).toBe('Marți, 29 decembrie, ora 06:10');
  expect(screen.getByRole('region', { name: 'Antrenament special' })).toBeTruthy();
});

it('când botul nu are niciun antrenament programat, pista nu promite unul din text', async () => {
  await acasa({ sesiune: null });
  expect(aleasa()).toBe('Sâmbătă, 26 decembrie, ora 11:00');
  fireEvent.click(within(pista()!).getByRole('button', { name: 'Marți, 29 decembrie' }));
  expect(screen.getByRole('heading', { name: 'Zi fără antrenament în grup' })).toBeTruthy();
  expect(within(pista()!).queryByText('06:10')).toBeNull();
});

it('fără antrenament și fără eveniment pista lipsește', async () => {
  await acasa({ sesiune: null, anuntat: false });
  expect(pista()).toBeNull();
});

it('antrenamentul din ziua evenimentului se scrie pe cardul de rezervare', async () => {
  await acasa({ start: '2026-12-29T11:00:00' });
  expect(aleasa()).toBe('Marți, 29 decembrie, ora 11:00');
  expect(screen.getByText('Următorul antrenament').parentElement!.textContent).toContain('29 decembrie 2026');
});

it('dacă setările nu vin, fotografiile nu apar, fiindcă nu se știe care sunt ascunse', async () => {
  await acasa({ stare: 'error' });
  expect(screen.queryByRole('region', { name: 'Fotografii de la antrenamente' })).toBeNull();
  expect(screen.getByRole('button', { name: 'Prima vizită' })).toBeTruthy();
});

it('la „Despre noi" e deschis un singur panou, iar introducerea rămâne întreagă', async () => {
  await acasa({ settings: { intro: 'Suntem o comunitate.\n\nNe susținem.' } });
  const panou = (nume: string) => screen.getByRole('button', { name: nume }).getAttribute('aria-expanded');
  expect(document.querySelector('#despre-noi p')!.textContent).toBe('Suntem o comunitate.\n\nNe susținem.');
  expect(panou('Prima vizită')).toBe('true');
  fireEvent.click(screen.getByRole('button', { name: 'Cum ne antrenăm' }));
  expect([panou('Prima vizită'), panou('Cum ne antrenăm')]).toEqual(['false', 'true']);
  fireEvent.click(screen.getByRole('button', { name: 'Cum ne antrenăm' }));
  expect(panou('Cum ne antrenăm')).toBe('false');
});

it('titlul din admin se citește întreg, cu sau fără numele grupului la capăt', async () => {
  await acasa({ settings: { heading: 'Noi suntem Run + Lift' } });
  expect(screen.getByRole('heading', { level: 1, name: 'Noi suntem Run + Lift' })).toBeTruthy();
  cleanup();
  await acasa({ settings: { heading: 'Alergăm împreună' } });
  expect(screen.getByRole('heading', { level: 1, name: 'Alergăm împreună' })).toBeTruthy();
});
