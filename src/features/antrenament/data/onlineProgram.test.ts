import { describe, expect, it } from 'vitest';
import { onlineProgramHasGaps, parseOnlineProgram } from './onlineProgram';

const training = { status: 'training', title: 'Intervalli', blocks: [{ title: 'A', text: '4 × 300 m', videos: [] }] };
const rest = { status: 'rest', title: '', blocks: [] };
const week = { title: '', days: [training, rest, rest, rest, rest, rest, rest] };
const plan = { version: 1, title: 'Pregătire HYROX', source: 'Training Think Tank', sourceStart: '2026-09-07', weeks: Array.from({ length: 12 }, () => week) };

describe('programul online', () => {
  it('păstrează ordinea și textul integral al prescripției', () => {
    const result = parseOnlineProgram(plan);
    expect(result).toEqual(plan);
    expect(result && onlineProgramHasGaps(result)).toBe(false);
  });

  it('validează calendarul și marchează separat o zi neverificată', () => {
    expect(parseOnlineProgram({ ...plan, sourceStart: '2026-02-30' })).toBeNull();
    expect(parseOnlineProgram({ ...plan, weeks: [{ ...week, days: week.days.slice(1) }] })).toBeNull();
    const partial = parseOnlineProgram({
      ...plan, weeks: [{ ...week, days: [{ ...rest, status: 'unverified' }, ...week.days.slice(1)] }],
    });
    expect(partial && onlineProgramHasGaps(partial)).toBe(true);
  });

  it('refuză blocurile goale, notițele ascunse și embedurile arbitrare', () => {
    for (const block of [
      { ...training.blocks[0], text: '  ' },
      { ...training.blocks[0], hiddenNotes: 'Privat' },
      { ...training.blocks[0], videos: ['https://example.com/video'] },
    ]) {
      const invalid = { ...training, blocks: [block] };
      expect(parseOnlineProgram({ ...plan, weeks: [{ ...week, days: [invalid, ...week.days.slice(1)] }] })).toBeNull();
    }
  });
});
