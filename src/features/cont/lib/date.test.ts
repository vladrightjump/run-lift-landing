import { expect, it } from 'vitest';
import { vechime } from './date';

it.each([
  ['2026-12-01', '2026-12-23', undefined],
  ['2026-11-24', '2026-12-23', undefined],
  ['2026-11-23', '2026-12-23', '1 lună'],
  ['2026-07-21', '2026-12-23', '5 luni'],
  ['2025-12-23', '2026-12-23', '1 an'],
  ['2024-10-30', '2026-12-01', '2 ani și 1 lună'],
])('de la %s până la %s: %s', (din, azi, text) => { expect(vechime(din, azi)).toBe(text); });
