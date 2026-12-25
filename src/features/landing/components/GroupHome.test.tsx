import { fireEvent, render, screen } from '@testing-library/react';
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
  if (sesiune) await screen.findByRole('link', { name: /Rezervă primul antrenament/ });
  else await screen.findByText('Momentan nu sunt înscrieri deschise.');
};
const cadranul = () => screen.queryByRole('slider', { name: 'Ziua de pe cadran' });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: Date.parse('2026-12-25T11:30:00+02:00') });
  vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

it('evenimentul din următoarele șapte zile stă pe cadran, nu și pe card', async () => {
  await acasa();
  expect(cadranul()!.getAttribute('aria-valuetext')).toBe('Sâmbătă, 26 decembrie, ora 11:00');
  expect(screen.getAllByRole('heading', { name: 'Antrenament special' })).toHaveLength(1);
  // Antrenamentul se vede pe cadran, deci cardul de rezervare nu îl mai repetă.
  expect(screen.queryByText('Următorul antrenament')).toBeNull();
});

it('un eveniment mai îndepărtat rămâne pe cardul lui, iar cadranul arată antrenamentele', async () => {
  await acasa({ start: '2027-02-06T11:00:00' });
  expect(cadranul()!.getAttribute('aria-valuetext')).toBe('Marți, 29 decembrie, ora 06:10');
  expect(screen.getByRole('region', { name: 'Antrenament special' })).toBeTruthy();
});

it('când botul nu are niciun antrenament programat, cadranul nu promite unul din text', async () => {
  await acasa({ sesiune: null });
  expect(cadranul()!.getAttribute('aria-valuetext')).toBe('Sâmbătă, 26 decembrie, ora 11:00');
  fireEvent.change(cadranul()!, { target: { value: '4' } });
  expect(screen.getByRole('heading', { name: 'Nu e antrenament' })).toBeTruthy();
  expect(screen.queryByText('antrenament în grup')).toBeNull();
});

it('fără antrenament și fără eveniment cadranul lipsește', async () => {
  await acasa({ sesiune: null, anuntat: false });
  expect(cadranul()).toBeNull();
});

it('antrenamentul din ziua evenimentului se scrie pe cardul de rezervare', async () => {
  await acasa({ start: '2026-12-29T11:00:00' });
  expect(cadranul()!.getAttribute('aria-valuetext')).toBe('Marți, 29 decembrie, ora 11:00');
  expect(screen.getByText('Următorul antrenament').parentElement!.textContent).toContain('29 decembrie 2026');
});

it('dacă setările nu vin, lângă panouri nu rămâne o ramă goală', async () => {
  await acasa({ stare: 'error' });
  expect(document.getElementById('despre-noi')!.children).toHaveLength(1);
});

it('fotografia de lângă panouri urmează panoul deschis și sare peste cele ascunse în admin', async () => {
  await acasa({ settings: { hiddenPhotos: ['park-circuit-team'] } });
  const panou = (nume: string) => screen.getByRole('button', { name: nume });
  expect(panou('Prima vizită').getAttribute('aria-expanded')).toBe('true');
  fireEvent.click(panou('Cum ne antrenăm'));
  expect([panou('Prima vizită'), panou('Cum ne antrenăm')].map((b) => b.getAttribute('aria-expanded'))).toEqual(['false', 'true']);
  const despre = document.getElementById('despre-noi')!;
  expect(despre.querySelector('[data-aleasa="true"] img')!.getAttribute('src')).toContain('park-kettlebell-lift');
  expect(despre.innerHTML).not.toContain('park-circuit-team');
  fireEvent.click(panou('Cum ne antrenăm'));
  expect(panou('Cum ne antrenăm').getAttribute('aria-expanded')).toBe('false');
});
