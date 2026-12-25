import { describe, expect, it } from 'vitest';
import { mutaLuni, mutaZile, zileLuna } from './zile';

describe('zilele de calendar', () => {
  it('trec peste capătul lunii, al anului și peste ora de vară', () => {
    expect(mutaZile('2026-12-31', 1)).toBe('2027-01-01');
    expect(mutaZile('2026-03-29', 1)).toBe('2026-03-30');
    expect(mutaZile('2026-03-01', -1)).toBe('2026-02-28');
  });

  it('o lună mai scurtă oprește ziua la ultima ei', () => {
    expect(mutaLuni('2026-01-31', 1)).toBe('2026-02-28');
    expect(mutaLuni('2028-01-31', 1)).toBe('2028-02-29');
    expect(mutaLuni('2026-01-15', -1)).toBe('2025-12-15');
  });

  it('prima zi cade sub ziua ei din săptămână', () => {
    // 1 decembrie 2026 e marți.
    const zile = zileLuna('2026-12-26');
    expect(zile.slice(0, 2)).toEqual([null, '2026-12-01']);
    expect(zile.at(-1)).toBe('2026-12-31');
  });
});
