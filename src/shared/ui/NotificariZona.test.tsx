import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { NotificariZona } from './NotificariZona';

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });
const trece = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });

it('pleacă singură după 8 secunde, dar nu cât timp e sub mouse', () => {
  const inchide = vi.fn();
  render(<NotificariZona notificari={[{ id: 'a', titlu: 'Ana vine la antrenament' }]} onInchide={inchide} />);
  const card = screen.getByText('Ana vine la antrenament');
  fireEvent.pointerEnter(card, { pointerType: 'mouse' });
  trece(20_000);
  expect(inchide).not.toHaveBeenCalled();
  fireEvent.pointerLeave(card);
  trece(8_000);
  trece(300);
  expect(inchide).toHaveBeenCalledExactlyOnceWith('a');
});

it('acțiunea se face o dată, apoi notificarea se strânge', () => {
  const inchide = vi.fn();
  const vezi = vi.fn();
  render(<NotificariZona notificari={[{ id: 'a', titlu: 'Ana', actiune: { eticheta: 'Vezi', onAlege: vezi } }]} onInchide={inchide} />);
  fireEvent.click(screen.getByRole('button', { name: 'Vezi' }));
  trece(300);
  expect(vezi).toHaveBeenCalledOnce();
  expect(inchide).toHaveBeenCalledExactlyOnceWith('a');
});
