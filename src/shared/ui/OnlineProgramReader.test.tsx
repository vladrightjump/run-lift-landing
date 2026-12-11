import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { OnlineProgram, OnlineProgramDay } from '../content/onlineProgram';
import { OnlineProgramReader } from './OnlineProgramReader';

const empty: OnlineProgramDay = { status: 'rest', title: '', blocks: [] };
const program: OnlineProgram = {
  version: 1, title: 'HYROX · 12 săptămâni', source: 'Sursa programului', sourceStart: '2026-09-07',
  weeks: Array.from({ length: 12 }, (_, index) => ({
    title: '',
    days: [{
      status: 'training', title: `Sesiunea ${index + 1}`,
      blocks: [{ title: 'Intervale', text: `${index + 1} × 400 m\nPauză 60 s`, videos: [] }],
    }, empty, empty, empty, empty, empty, empty],
  })),
};

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.useRealTimers();
});

describe('cititorul programului online', () => {
  it('navighează din prima în ultima săptămână și distinge odihna', () => {
    render(<OnlineProgramReader program={program} preview />);
    expect(screen.getByRole('heading', { name: 'Sesiunea 1' })).toBeTruthy();
    expect(screen.getByText(/1 × 400 m/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Săptămâna'), { target: { value: '11' } });
    expect(screen.getByRole('heading', { name: 'Sesiunea 12' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Ziua 7.*odihnă/ }));
    expect(screen.getByRole('heading', { name: 'Zi de odihnă' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Jurnalul zilei' })).toBeNull();
  });

  it('păstrează data de start implicită când sportivul revine a doua zi', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-11T12:00:00Z'));
    const first = render(<OnlineProgramReader program={program} />);
    expect(screen.getByRole('heading', { name: 'Sesiunea 1' })).toBeTruthy();
    first.unmount();

    vi.setSystemTime(new Date('2026-12-12T12:00:00Z'));
    render(<OnlineProgramReader program={program} />);
    expect(screen.getByLabelText('Prima zi a programului')).toHaveProperty('value', '2026-12-11');
    expect(screen.getByRole('heading', { name: 'Zi de odihnă' })).toBeTruthy();
  });

  it('salvează jurnalul local și îl separă de sesiunea republicată', () => {
    const initial = render(<OnlineProgramReader program={program} />);
    fireEvent.change(screen.getByLabelText('Prima zi a programului'), { target: { value: '2026-09-07' } });
    fireEvent.change(screen.getByLabelText('Săptămâna'), { target: { value: '0' } });
    fireEvent.click(screen.getByRole('button', { name: /Ziua 1.*antrenament/ }));
    fireEvent.change(screen.getByLabelText('Rezultat sau observații'), { target: { value: '4:20/km' } });
    fireEvent.click(screen.getByRole('checkbox', { name: 'Am terminat antrenamentul' }));
    fireEvent.click(screen.getByRole('button', { name: 'Salvează jurnalul' }));
    expect(screen.getByText('Jurnal salvat în acest browser.')).toBeTruthy();
    initial.unmount();

    const repeat = render(<OnlineProgramReader program={program} />);
    fireEvent.change(screen.getByLabelText('Săptămâna'), { target: { value: '0' } });
    expect(screen.getByLabelText('Rezultat sau observații')).toHaveProperty('value', '4:20/km');
    const revision = {
      ...program,
      weeks: program.weeks.map((week, weekIndex) => weekIndex === 0 ? {
        ...week, days: week.days.map((day, index) => index === 0 ? { ...day, title: 'Altă sesiune' } : day),
      } : week),
    };
    repeat.rerender(<OnlineProgramReader program={revision} />);
    expect(screen.getByRole('heading', { name: 'Altă sesiune' })).toBeTruthy();
    expect(screen.getByLabelText('Rezultat sau observații')).toHaveProperty('value', '');
  });
});
