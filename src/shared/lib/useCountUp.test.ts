// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { useCountUp } from './useCountUp';

// Cadrele se dau de mână, cu ceasul lor: așa se văd și valorile de pe parcurs.
let cadre: Map<number, FrameRequestCallback>;
let acum: number;
let faraMiscare: boolean;

const cadru = (timp: number) => {
  acum = timp;
  const deRulat = [...cadre.values()];
  cadre.clear();
  act(() => deRulat.forEach((ruleaza) => ruleaza(timp)));
};

const contor = (initial: number | null) =>
  renderHook(({ tinta }) => useCountUp(tinta), { initialProps: { tinta: initial } });

beforeEach(() => {
  cadre = new Map();
  acum = 0;
  faraMiscare = false;
  let urmatorul = 0;
  vi.stubGlobal('requestAnimationFrame', (ruleaza: FrameRequestCallback) => {
    cadre.set(++urmatorul, ruleaza);
    return urmatorul;
  });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => cadre.delete(id));
  vi.stubGlobal('matchMedia', () => ({ matches: faraMiscare }));
  vi.spyOn(performance, 'now').mockImplementation(() => acum);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('useCountUp', () => {
  test('cât ținta e null, întoarce null și nu animează', () => {
    const { result } = contor(null);
    expect(result.current).toBeNull();
    expect(cadre.size).toBe(0);
  });

  test('prima valoare urcă de la 0 la țintă în 700 ms, cu easeOutCubic', () => {
    const { result } = contor(100);
    expect(result.current).toBeNull();

    cadru(0);
    expect(result.current).toBe(0);
    cadru(350);
    expect(result.current).toBe(88);
    cadru(700);
    expect(result.current).toBe(100);
    expect(cadre.size).toBe(0);
  });

  test('o țintă nouă pornește de la cea dinainte', () => {
    const { result, rerender } = contor(100);
    cadru(700);

    rerender({ tinta: 200 });
    expect(result.current).toBe(100);
    cadru(700);
    expect(result.current).toBe(100);
    cadru(1050);
    expect(result.current).toBe(188);
    cadru(1400);
    expect(result.current).toBe(200);
    expect(cadre.size).toBe(0);
  });

  test('fără mișcare: ținta apare pe loc, și la schimbare', () => {
    faraMiscare = true;
    const { result, rerender } = contor(42);
    expect(result.current).toBe(42);
    expect(cadre.size).toBe(0);

    rerender({ tinta: 50 });
    expect(result.current).toBe(50);
    expect(cadre.size).toBe(0);
  });

  test('aceeași țintă nu animează din nou, nici după o trecere prin null', () => {
    const { result, rerender } = contor(100);
    cadru(700);

    rerender({ tinta: 100 });
    expect(cadre.size).toBe(0);
    rerender({ tinta: null });
    expect(result.current).toBe(100);
    rerender({ tinta: 100 });
    expect(result.current).toBe(100);
    expect(cadre.size).toBe(0);
  });

  test('prima valoare 0 apare fără animație', () => {
    const { result } = contor(0);
    expect(result.current).toBe(0);
    expect(cadre.size).toBe(0);
  });

  test('ținta schimbată pe parcurs repornește de la ultima valoare așezată', () => {
    const { result, rerender } = contor(100);
    cadru(350);

    rerender({ tinta: 200 });
    cadru(350);
    expect(result.current).toBe(0);
    cadru(1050);
    expect(result.current).toBe(200);
  });

  test('întoarsă pe parcurs la valoarea de plecare, sare direct la ea', () => {
    const { result, rerender } = contor(100);
    cadru(700);
    rerender({ tinta: 200 });
    cadru(1050);

    rerender({ tinta: 100 });
    expect(result.current).toBe(100);
    expect(cadre.size).toBe(0);
  });
});
