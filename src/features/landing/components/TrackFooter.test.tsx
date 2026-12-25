import { render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { raspunde } from '../../../../tests/support/linkEmail';
import { TrackFooter } from './TrackFooter';

beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'], now: Date.parse('2026-12-25T11:30:00+02:00') }); });
afterEach(() => { vi.useRealTimers(); });

const subsol = (programUrl: string, sesiune: object | null) => {
  raspunde('public_trial_config', { body: { enabled: true, bot_username: 'ParkTrialBot', next_session: sesiune } });
  render(<TrackFooter programUrl={programUrl} schedule="Marți și joi, de la 06:10" trainingLocation="Parcul Râșcani" />);
  return within(screen.getByRole('contentinfo'));
};
const culoare = () => within(screen.getByRole('navigation', { name: 'Linkuri' })).getAllByRole('link').map((a) => a.getAttribute('href'));

it('are un culoar de link și următoarea întâlnire, cu locul spus de bot', async () => {
  const footer = subsol('/antrenament', { starts_at: '2026-12-29T04:10:00Z', location: 'Sala grupului' });
  expect(culoare()).toEqual(['/despre-noi', '/antrenament', '/cont', 'https://instagram.com/we_run_and_lift']);
  expect((await footer.findByRole('link', { name: 'Rezervă primul antrenament' })).getAttribute('href')).toContain('ParkTrialBot');
  expect(footer.getByText('Sala grupului')).toBeTruthy();
  expect(footer.getByRole('link', { name: 'Confidențialitate' }).getAttribute('href')).toBe('/confidentialitate');
});

it('fără antrenament programat și fără program online rămân linkurile și locul obișnuit', async () => {
  const footer = subsol('', null);
  expect(culoare()).toEqual(['/despre-noi', '/cont', 'https://instagram.com/we_run_and_lift']);
  expect(await footer.findByText('Parcul Râșcani')).toBeTruthy();
  expect(footer.queryByRole('link', { name: 'Rezervă primul antrenament' })).toBeNull();
});
