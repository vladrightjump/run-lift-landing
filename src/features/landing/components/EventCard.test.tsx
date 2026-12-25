import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { EventConfigProvider } from '../../../shared/lib/useEventConfig';
import { SNAPSHOT_CONFIG } from '../../../shared/content/eventConfig';
import { EventCard } from './EventCard';
import { useNow } from '../../../shared/lib/useNow';
import { useEveniment } from './useEveniment';

const eveniment = {
  ...SNAPSHOT_CONFIG,
  eventName: 'Antrenament special de Anul Nou',
  tz: '+02:00',
  start: '2026-12-26T11:00:00',
  durationHours: 1,
  registrationDeadline: '2026-12-26T10:00:00',
  launchAt: '2026-12-22T10:00:00',
  showComingSoon: false,
};
const Card = () => {
  const publicat = useEveniment(useNow(60_000));
  return publicat && <EventCard eveniment={publicat} />;
};
const laOra = (iso: string, peste = {}) => {
  vi.setSystemTime(new Date(iso));
  return render(<EventConfigProvider override={{ ...eveniment, ...peste }}><Card /></EventConfigProvider>);
};

beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe('EventCard', () => {
  it('arată evenimentul și duce la înscriere', () => {
    laOra('2026-12-22T12:00:00+02:00');
    expect(screen.getByRole('heading', { name: 'Antrenament special de Anul Nou' })).toBeTruthy();
    expect(screen.getByText('Sâmbătă, 26 decembrie 2026, ora 11:00')).toBeTruthy();
    expect(screen.getByRole('link', { name: /Înscrie-te/ }).getAttribute('href')).toBe('/inscriere');
  });

  it('după deadline rămâne vizibil, fără buton', () => {
    laOra('2026-12-26T10:00:00+02:00');
    expect(screen.queryByRole('link', { name: /Înscrie-te/ })).toBeNull();
    expect(screen.getByText('Înscrierile s-au închis.')).toBeTruthy();
  });

  it('dispare la finalul evenimentului', () => {
    expect(laOra('2026-12-26T12:00:00+02:00').container.innerHTML).toBe('');
  });

  it('nu scurge un eveniment aflat încă în Coming Soon', () => {
    expect(laOra('2026-12-22T09:00:00+02:00', { showComingSoon: true }).container.innerHTML).toBe('');
  });
});
