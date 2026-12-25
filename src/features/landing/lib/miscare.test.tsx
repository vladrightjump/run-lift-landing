import { act, render } from '@testing-library/react';
import { useRef } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useAparut, useLaDerulare, useViteza } from './miscare';

const arata = (el: HTMLElement) => el.style.setProperty('--derulat', String(window.scrollY));
const ritm = { playbackRate: 1 };
function Proba() {
  const { loc, aparut } = useAparut<HTMLDivElement>();
  const lista = useRef<HTMLUListElement>(null);
  useLaDerulare(loc, arata);
  useViteza(lista);
  return <div ref={loc} data-testid="loc" data-aparut={aparut}><ul ref={(ul) => {
    lista.current = ul;
    if (ul) Object.assign(ul.children[0], { getAnimations: () => [ritm] });
  }}><li /></ul></div>;
}
const deruleaza = (y: number) => { vi.stubGlobal('scrollY', y); window.dispatchEvent(new Event('scroll')); vi.advanceTimersToNextFrame(); };

let anunta: (e: { isIntersecting: boolean }[]) => void;
beforeEach(() => {
  vi.useFakeTimers();
  ritm.playbackRate = 1;
  vi.stubGlobal('IntersectionObserver', class { constructor(f: typeof anunta) { anunta = f; } observe() {} disconnect() {} });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

it('secțiunea apare când ajunge pe ecran, iar derularea îi mută valorile și grăbește coloanele', () => {
  const { getByTestId, unmount } = render(<Proba />), loc = getByTestId('loc');
  expect([loc.dataset.aparut, loc.style.getPropertyValue('--derulat')]).toEqual(['false', '0']);
  act(() => anunta([{ isIntersecting: true }]));
  expect(loc.dataset.aparut).toBe('true');

  deruleaza(120);
  expect(loc.style.getPropertyValue('--derulat')).toBe('120');
  expect(ritm.playbackRate).toBeGreaterThan(5);
  vi.advanceTimersByTime(2000);
  expect(ritm.playbackRate).toBe(1);

  unmount();
  deruleaza(400);
  expect(loc.style.getPropertyValue('--derulat')).toBe('120');
});

it('cu mișcarea redusă totul se vede de la început și nimic nu urmărește derularea', () => {
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  const loc = render(<Proba />).getByTestId('loc');
  deruleaza(120);
  expect([loc.dataset.aparut, loc.style.getPropertyValue('--derulat'), ritm.playbackRate]).toEqual(['true', '', 1]);
});
