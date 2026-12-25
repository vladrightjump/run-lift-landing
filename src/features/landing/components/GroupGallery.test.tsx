import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { groupPhotos, photoSource } from '../../../shared/content/groupHome';
import { GroupGallery } from './GroupGallery';

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  Object.assign(HTMLDialogElement.prototype, {
    showModal(this: HTMLDialogElement) { this.setAttribute('open', ''); },
    close(this: HTMLDialogElement) {
      this.removeAttribute('open');
      fireEvent(this, new Event('close'));
    },
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  Reflect.deleteProperty(HTMLDialogElement.prototype, 'showModal');
  Reflect.deleteProperty(HTMLDialogElement.prototype, 'close');
});

it('alege fotografia din fâșii, glisor și săgeți, apoi o deschide întreagă', () => {
  render(<GroupGallery hiddenPhotos={[]} crops={{ [groupPhotos[0].id]: { x: 22, y: 55, zoom: 140 } }} />);
  const photos = within(screen.getByRole('list'));
  const first = photos.getByRole('button', { name: groupPhotos[0].title });
  const last = photos.getByRole('button', { name: groupPhotos.at(-1)!.title });
  const slider = screen.getByRole<HTMLInputElement>('slider', { name: 'Alege fotografia' });

  fireEvent.keyDown(photos.getByRole('button', { name: groupPhotos[1].title }), { key: 'End' });
  expect(last.getAttribute('aria-current')).toBe('true');
  expect(document.activeElement).toBe(last);
  fireEvent.keyDown(last, { key: 'Home' });
  expect(first.getAttribute('aria-current')).toBe('true');
  fireEvent.change(slider, { target: { value: '4' } });
  expect(screen.getByText(`5 din ${groupPhotos.length}`)).toBeTruthy();
  expect(slider.getAttribute('aria-valuetext')).toBe(`${groupPhotos[4].title}, 5 din ${groupPhotos.length}`);

  fireEvent.click(first);
  expect(first.getAttribute('aria-current')).toBe('true');
  expect(screen.queryByRole('dialog')).toBeNull();
  fireEvent.click(first);
  const dialog = within(screen.getByRole('dialog'));
  expect(dialog.getByRole('img').getAttribute('src')).toBe(photoSource(groupPhotos[0].id, 'full'));
  expect(dialog.getByRole<HTMLButtonElement>('button', { name: 'Fotografia anterioară' }).disabled).toBe(true);
  fireEvent.keyDown(screen.getByRole('dialog'), { key: 'ArrowRight' });
  expect(dialog.getByRole('img').getAttribute('src')).toBe(photoSource(groupPhotos[1].id, 'full'));
  fireEvent.click(dialog.getByRole('button', { name: 'Fotografia următoare' }));
  expect(dialog.getByRole('img').getAttribute('src')).toBe(photoSource(groupPhotos[2].id, 'full'));
  fireEvent.click(dialog.getByRole('button', { name: 'Închide fotografia' }));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(document.activeElement).toBe(photos.getByRole('button', { name: groupPhotos[2].title }));
});

it('trasul peste fâșii mută fotografia fără să o deschidă', () => {
  render(<GroupGallery hiddenPhotos={[]} crops={{}} />);
  const list = screen.getByRole('list');
  const second = within(list).getByRole('button', { name: groupPhotos[1].title });
  // Degetul e simulat, deci jsdom nu cunoaște un pointer activ pe care să-l poată prinde.
  list.setPointerCapture = vi.fn();
  const deget = (tip: string, clientX: number) => fireEvent(second, new MouseEvent(tip, { bubbles: true, clientX, buttons: 1 }));
  deget('pointerdown', 300);
  deget('pointermove', 290);
  expect(second.getAttribute('aria-current')).toBe('true');
  deget('pointermove', 180);
  fireEvent.click(second);
  expect(within(list).getByRole('button', { name: groupPhotos[3].title }).getAttribute('aria-current')).toBe('true');
  expect(screen.queryByRole('dialog')).toBeNull();
  // După tras, Enter pe fotografia aleasă o deschide.
  const aleasa = within(list).getByRole('button', { name: groupPhotos[3].title });
  fireEvent.keyDown(aleasa, { key: 'Enter' });
  fireEvent.click(aleasa);
  expect(screen.getByRole('dialog')).toBeTruthy();
});

it('afișează doar fotografiile rămase și ascunde galeria dacă nu mai are fotografii', () => {
  const allExceptLast = groupPhotos.slice(0, -1).map(({ id }) => id);
  const { rerender } = render(<GroupGallery hiddenPhotos={allExceptLast} crops={{}} />);
  const last = groupPhotos[groupPhotos.length - 1];
  const slide = screen.getByRole('button', { name: last.title });
  expect(screen.getAllByRole('listitem')).toHaveLength(1);
  expect(screen.queryByRole('slider')).toBeNull();
  fireEvent.click(slide);
  expect(within(screen.getByRole('dialog')).getByRole('img').getAttribute('src')).toBe(photoSource(last.id, 'full'));

  rerender(<GroupGallery hiddenPhotos={[...allExceptLast, last.id]} crops={{}} />);
  expect(screen.queryByRole('region', { name: 'Fotografii de la antrenamente' })).toBeNull();
  expect(screen.queryByRole('dialog')).toBeNull();
});
