import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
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

function chooseWeek(week: number) {
  fireEvent.click(screen.getByRole('button', { name: /^Săptămâna.*din 12/ }));
  fireEvent.click(within(screen.getByRole('dialog', { name: 'Alege săptămâna' }))
    .getByRole('button', { name: `Săptămâna ${week}` }));
}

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
    expect(screen.queryByText('Sursa programului')).toBeNull();
    chooseWeek(12);
    expect(screen.getByRole('heading', { name: 'Sesiunea 12' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Ziua 7.*odihnă/ }));
    expect(screen.getByRole('heading', { name: 'Zi de odihnă' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Jurnalul zilei' })).toBeNull();
  });

  it('omite linkul din rândul RPE Chart și păstrează instrucțiunile și demonstrația', () => {
    const workout: OnlineProgramDay = {
      status: 'training',
      title: 'Sesiunea de forță',
      blocks: [{
        title: 'Genuflexiuni',
        text: '4 seturi de 6 repetări\r\nGenuflexiuni\r\nEfort 7/10 RPE\r\n RPE Chart: https://example.com/rpe.pdf\r\n\r\nOdd Sets:\r\nPauză 90 de secunde\r\nRPE CHART: https://example.com/rpe.pdf\r\nPăstrează ritmul constant.',
        videos: ['example1234'],
      }],
    };
    render(<OnlineProgramReader program={{
      ...program,
      weeks: [{ title: '', days: [workout, empty, empty, empty, empty, empty, empty] }],
    }} preview />);

    expect(screen.queryByText(/rpe chart|rpe\.pdf/i)).toBeNull();
    expect(screen.getAllByText('Genuflexiuni')).toHaveLength(1);
    expect(screen.getByText('4 × 6 repetări').closest('li')).toBeTruthy();
    expect(screen.getByText('7/10 RPE')).toBeTruthy();
    expect(screen.getByText('Odd Sets:').tagName).toBe('STRONG');
    expect(screen.getByText('90 de secunde').closest('li')).toBeTruthy();
    expect(screen.getByText('Păstrează ritmul constant.').tagName).toBe('P');
    const exercise = within(screen.getByRole('article', { name: 'Genuflexiuni' }));
    fireEvent.click(exercise.getByRole('button', { name: 'Genuflexiuni' }));
    expect(exercise.queryByRole('list')).toBeNull();
    expect(exercise.getByRole('link', { name: 'Video pentru Genuflexiuni' }))
      .toHaveProperty('href', 'https://www.youtube.com/watch?v=example1234');
  });

  it('arată descărcarea ca informație și păstrează țintele în afara notelor pliante', () => {
    render(<OnlineProgramReader program={{
      ...program,
      weeks: [{ title: '', days: [{
        status: 'training', title: 'Sesiune de descărcare', blocks: [
          { title: 'DELOAD WEEK', text: 'DELOAD WEEK', videos: [] },
          {
            title: 'Walking Lunge',
            text: ['2-4 TOTAL SETS, Athletes choice:', '4 sets of 15 reps', 'Rest as needed',
              '15 steps per leg', 'Perform reps @ 5/10 RPE - keep the load comfortable.',
              'Your choice in style of squat.', 'Press evenly through both feet.'].join('\n'),
            videos: [],
          },
        ],
      }, empty, empty, empty, empty, empty, empty] }],
    }} preview />);
    expect(screen.getByText('DELOAD WEEK').closest('details')).toBeNull();
    expect(screen.getByText(/less volume or intensity/)).toBeTruthy();
    expect(screen.getByText('2–4 sets · athlete’s choice')).toBeTruthy();
    expect(screen.getByText('4 × 15 reps')).toBeTruthy();
    expect(screen.getByText('As needed')).toBeTruthy();
    expect(screen.getByText('15 steps per leg')).toBeTruthy();
    const notes = screen.getByText('Coach notes').closest('details');
    expect(notes?.open).toBe(false);
    expect(screen.getByText('5/10 RPE').closest('details')).not.toBe(notes);
    expect(screen.getByText('keep the load comfortable.').closest('details')).toBe(notes);
    expect(screen.getByText('Your choice in style of squat.').closest('details')).toBe(notes);
    expect(screen.getByText('Press evenly through both feet.').closest('details')).not.toBe(notes);
  });

  it('arată mișcările și pauzele circuitului în ordinea prescrisă', () => {
    render(<OnlineProgramReader program={{
      ...program,
      weeks: [{ title: '', days: [{
        status: 'training', title: 'Circuit',
        blocks: [{
          title: 'Strength circuit',
          text: ['Two Total Sets:', 'Max Dumbbell Curl', 'Rest 30 seconds',
            'Max Ring Rows', 'rest 2min between sets', 'Keep the setup close.'].join('\n'),
          videos: [],
        }],
      }, empty, empty, empty, empty, empty, empty] }],
    }} preview />);

    const circuit = within(screen.getByRole('article', { name: 'Strength circuit' }));
    expect(circuit.getByText('Two Total Sets:').tagName).toBe('STRONG');
    const rows = circuit.getAllByRole('listitem').map(row => within(row));
    expect(rows).toHaveLength(4);
    expect(rows[0].getByText('Max Dumbbell Curl')).toBeTruthy();
    expect(rows[1].getByText('Rest')).toBeTruthy();
    expect(rows[1].getByText('30 seconds')).toBeTruthy();
    expect(rows[2].getByText('Max Ring Rows')).toBeTruthy();
    expect(rows[3].getByText('Rest between sets')).toBeTruthy();
    expect(rows[3].getByText('2 min')).toBeTruthy();
    expect(circuit.getByText('Keep the setup close.').tagName).toBe('P');
  });

  it('păstrează data de start implicită când sportivul revine a doua zi', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-11T12:00:00Z'));
    const first = render(<OnlineProgramReader program={program} />);
    expect(screen.getByRole('heading', { name: 'Sesiunea 1' })).toBeTruthy();
    first.unmount();

    vi.setSystemTime(new Date('2026-12-12T12:00:00Z'));
    render(<OnlineProgramReader program={program} />);
    expect(screen.getByRole('button', { name: /Prima zi a programului.*11 decembrie 2026/i })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Zi de odihnă' })).toBeTruthy();
  });

  it('alege o dată în altă lună folosind tastatura și păstrează data la revenire', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2028-01-31T12:00:00Z'));
    const reader = render(<OnlineProgramReader program={program} />);
    const trigger = screen.getByRole('button', { name: /Prima zi a programului/i });
    trigger.focus();
    fireEvent.click(trigger);
    const picker = within(screen.getByRole('dialog', { name: 'Alege data de start' }));
    const january = picker.getByRole('button', { name: /31 ianuarie 2028/i });
    expect(document.activeElement).toBe(january);
    fireEvent.keyDown(january, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(picker.getByRole('button', { name: '1 februarie 2028' }));
    fireEvent.click(picker.getByRole('button', { name: /29 februarie 2028/i }));
    expect(document.activeElement).toBe(trigger);
    expect(screen.queryByRole('dialog', { name: 'Alege data de start' })).toBeNull();
    expect(localStorage.getItem('runlift-online-program:start')).toBe('2028-02-29');
    reader.unmount();
    render(<OnlineProgramReader program={program} />);
    expect(screen.getByRole('button', { name: /Prima zi a programului.*29 februarie 2028/i })).toBeTruthy();
  });

  it('salvează jurnalul local și îl separă de sesiunea republicată', () => {
    localStorage.setItem('runlift-online-program:start', '2026-09-07');
    const initial = render(<OnlineProgramReader program={program} />);
    chooseWeek(1);
    fireEvent.click(screen.getByRole('button', { name: /Ziua 1.*antrenament/ }));
    fireEvent.change(screen.getByLabelText('Rezultat sau observații'), { target: { value: '4:20/km' } });
    fireEvent.click(screen.getByRole('checkbox', { name: 'Am terminat antrenamentul' }));
    fireEvent.click(screen.getByRole('button', { name: 'Salvează jurnalul' }));
    expect(screen.getByText('Jurnal salvat în acest browser.')).toBeTruthy();
    initial.unmount();

    const repeat = render(<OnlineProgramReader program={program} />);
    chooseWeek(1);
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
