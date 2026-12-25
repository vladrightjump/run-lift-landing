import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useArc } from './useArc';

let cadre: Map<number, FrameRequestCallback>, id: number, ceas: number;
/** Rulează cadre de 16 ms cât timp arcul mai cere. */
const ruleaza = () => {
  for (let i = 0; i < 400 && cadre.size; i++) act(() => {
    const acum = [...cadre.values()];
    cadre.clear();
    ceas += 16;
    acum.forEach((cadru) => cadru(ceas));
  });
};

beforeEach(() => {
  cadre = new Map(); id = 0; ceas = performance.now();
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  vi.stubGlobal('requestAnimationFrame', (cadru: FrameRequestCallback) => { cadre.set(++id, cadru); return id; });
  vi.stubGlobal('cancelAnimationFrame', (care: number) => { cadre.delete(care); });
});
afterEach(() => { vi.unstubAllGlobals(); });

it('ia drumul scurt peste capătul inelului și se oprește la țintă', () => {
  const { result, rerender } = renderHook(({ tinta }) => useArc(tinta, 7), { initialProps: { tinta: 6.5 } });
  rerender({ tinta: 0.5 });
  ruleaza();
  expect(result.current.loc).toBe(7.5);
  expect(cadre.size).toBe(0);
});

it('cât e ținută stă unde o duce degetul, iar lăsată se întoarce la ziua aleasă', () => {
  const { result, rerender } = renderHook(({ tinta }) => useArc(tinta, 7), { initialProps: { tinta: 1.5 } });
  act(() => result.current.trage(3.2));
  rerender({ tinta: 3.5 });
  expect([result.current.loc, cadre.size]).toEqual([3.2, 0]);
  act(() => result.current.lasa());
  ruleaza();
  expect(result.current.loc).toBe(3.5);
});

it('plecarea din pagină oprește animația', () => {
  const { rerender, unmount } = renderHook(({ tinta }) => useArc(tinta, 7), { initialProps: { tinta: 1.5 } });
  rerender({ tinta: 4.5 });
  expect(cadre.size).toBe(1);
  unmount();
  expect(cadre.size).toBe(0);
});
