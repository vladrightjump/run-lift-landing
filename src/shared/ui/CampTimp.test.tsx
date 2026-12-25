// @vitest-environment jsdom
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { CampNumar } from './CampNumar';
import { CampTimp } from './CampTimp';

/** Calendarul, ceasul și numărul scriu în câmpul din formular, ca o mână pe tastatură. */
const setLatime = (telefon: boolean) => {
  window.matchMedia = vi.fn().mockImplementation((q: string) => ({
    matches: telefon && q.includes('max-width'), media: q, addEventListener: vi.fn(), removeEventListener: vi.fn(),
  })) as unknown as typeof window.matchMedia;
};

beforeEach(() => {
  setLatime(false);
  vi.useFakeTimers({ now: new Date('2026-10-07T09:00:00Z') });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const Timp = ({ initial = '', ...rest }: { initial?: string } & Omit<Parameters<typeof CampTimp>[0], 'value' | 'onChange'>) => {
  const [valoare, setValoare] = useState(initial);
  return <label>Startul<CampTimp {...rest} value={valoare} onChange={(e) => setValoare(e.target.value)} /></label>;
};
const camp = () => screen.getByLabelText<HTMLInputElement>('Startul');
const deschide = () => fireEvent.keyDown(camp(), { key: 'ArrowDown', altKey: true });
const foaie = () => within(screen.getByRole('dialog'));

describe('CampTimp', () => {
  it('ziua aleasă în calendar ajunge în câmp, apoi foaia se închide', () => {
    render(<Timp type="date" initial="2026-10-09" />);
    deschide();
    expect(foaie().getByRole('button', { name: '9 octombrie 2026', pressed: true })).toBeTruthy();
    fireEvent.click(foaie().getByRole('button', { name: 'Luna următoare' }));
    fireEvent.click(foaie().getByRole('button', { name: '30 noiembrie 2026' }));
    expect(camp().value).toBe('2026-11-30');
    act(() => { vi.advanceTimersByTime(400); });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('zilele din afara limitelor nu se pot alege', () => {
    render(<Timp type="date" min="2026-10-08" max="2026-10-20" />);
    deschide();
    expect(foaie().getByRole<HTMLButtonElement>('button', { name: '7 octombrie 2026' }).disabled).toBe(true);
    expect(foaie().getByRole<HTMLButtonElement>('button', { name: '20 octombrie 2026' }).disabled).toBe(false);
    expect(foaie().queryByRole('button', { name: 'Azi' })).toBeNull();
  });

  it('data și ora se aleg împreună, iar Șterge golește câmpul', () => {
    render(<Timp type="datetime-local" initial="2026-12-26T11:00" />);
    deschide();
    fireEvent.keyDown(foaie().getByRole('spinbutton', { name: 'Ora' }), { key: 'ArrowUp' });
    expect(camp().value).toBe('2026-12-26T12:00');
    fireEvent.click(foaie().getByRole('button', { name: '27 decembrie 2026' }));
    expect(camp().value).toBe('2026-12-27T12:00');
    fireEvent.click(foaie().getByRole('button', { name: 'Șterge' }));
    expect(camp().value).toBe('');
  });

  it('pe telefon, după zi vine ceasul', () => {
    setLatime(true);
    render(<Timp type="datetime-local" />);
    deschide();
    expect(foaie().queryByRole('spinbutton', { name: 'Ora' })).toBeNull();
    fireEvent.click(foaie().getByRole('button', { name: '10 octombrie 2026' }));
    act(() => { vi.advanceTimersByTime(400); });
    expect(foaie().getByRole('spinbutton', { name: 'Ora' })).toBeTruthy();
  });

  it('un câmp blocat nu se deschide', () => {
    render(<Timp type="time" initial="06:30" disabled />);
    deschide();
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('CampNumar', () => {
  it('plus și minus țin limitele și cheamă onChange', () => {
    const Numar = () => {
      const [n, setN] = useState('2');
      return <label>Locuri<CampNumar value={n} min={1} max={3} onChange={(e) => setN(e.target.value)} /></label>;
    };
    const { container } = render(<Numar />);
    const [minus, plus] = container.querySelectorAll('button');
    const numar = screen.getByLabelText<HTMLInputElement>(/Locuri/);
    fireEvent.click(plus);
    fireEvent.click(plus);
    expect(numar.value).toBe('3');
    fireEvent.click(minus);
    fireEvent.click(minus);
    fireEvent.click(minus);
    expect(numar.value).toBe('1');
  });
});
