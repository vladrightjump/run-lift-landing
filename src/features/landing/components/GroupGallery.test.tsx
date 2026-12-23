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

it('navighează prin fotografii și deschide cadrul complet în dialog', () => {
  render(<GroupGallery hiddenPhotos={[]} crops={{ [groupPhotos[0].id]: { x: 22, y: 55, zoom: 140 } }} />);
  const photos = within(screen.getByRole('list'));
  const first = photos.getByRole('button', { name: groupPhotos[0].title });
  const last = photos.getByRole('button', { name: groupPhotos.at(-1)!.title });
  const next = screen.getByRole('button', { name: 'Fotografia următoare' });
  const previous = screen.getByRole<HTMLButtonElement>('button', { name: 'Fotografia anterioară' });
  const scroll = vi.fn();
  Object.assign(screen.getByRole('list'), { scrollTo: scroll });

  expect(previous.disabled).toBe(true);
  fireEvent.click(next);
  const second = photos.getByRole('button', { name: groupPhotos[1].title });
  expect(second.getAttribute('aria-current')).toBe('true');
  fireEvent.keyDown(second, { key: 'End' });
  expect(last.getAttribute('aria-current')).toBe('true');
  fireEvent.keyDown(last, { key: 'Home' });
  expect(first.getAttribute('aria-current')).toBe('true');

  fireEvent.click(first);
  const dialog = within(screen.getByRole('dialog'));
  expect(dialog.getByRole('img').getAttribute('src')).toBe(photoSource(groupPhotos[0].id, 'full'));
  fireEvent.keyDown(screen.getByRole('dialog'), { key: 'ArrowRight' });
  expect(dialog.getByRole('img').getAttribute('src')).toBe(photoSource(groupPhotos[1].id, 'full'));
  fireEvent.click(dialog.getByRole('button', { name: 'Fotografia următoare' }));
  expect(dialog.getByRole('img').getAttribute('src')).toBe(photoSource(groupPhotos[2].id, 'full'));
  fireEvent.click(dialog.getByRole('button', { name: 'Închide fotografia' }));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(scroll).toHaveBeenCalled();

  fireEvent.click(photos.getByRole('button', { name: groupPhotos[4].title }));
  expect(within(screen.getByRole('dialog')).getByRole('img').getAttribute('src')).toBe(photoSource(groupPhotos[4].id, 'full'));
  expect(screen.getByText(`5 din ${groupPhotos.length}`)).toBeTruthy();
});

it('afișează doar fotografiile rămase și ascunde galeria dacă nu mai are fotografii', () => {
  const allExceptLast = groupPhotos.slice(0, -1).map(({ id }) => id);
  const { rerender } = render(<GroupGallery hiddenPhotos={allExceptLast} crops={{}} />);
  const last = groupPhotos[groupPhotos.length - 1];
  const slide = screen.getByRole('button', { name: last.title });
  expect(screen.getAllByRole('listitem')).toHaveLength(1);
  expect(screen.queryByRole('button', { name: 'Fotografia următoare' })).toBeNull();
  fireEvent.click(slide);
  expect(within(screen.getByRole('dialog')).getByRole('img').getAttribute('src')).toBe(photoSource(last.id, 'full'));

  rerender(<GroupGallery hiddenPhotos={[...allExceptLast, last.id]} crops={{}} />);
  expect(screen.queryByRole('region', { name: 'Fotografii de la antrenamente' })).toBeNull();
  expect(screen.queryByRole('dialog')).toBeNull();
});
