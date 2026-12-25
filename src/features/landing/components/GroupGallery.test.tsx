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

const deschide = () => fireEvent.click(screen.getByRole('button', { name: 'Vezi fotografiile' }));

it('fotografiile curg pe patru coloane, fiecare anunțată o singură dată', () => {
  render(<GroupGallery hiddenPhotos={[]} crops={{ [groupPhotos[0].id]: { x: 22, y: 55, zoom: 140 } }} />);
  expect(screen.getAllByRole('list')).toHaveLength(4);
  expect(screen.getAllByRole('listitem')).toHaveLength(groupPhotos.length);
  // A doua copie, de care are nevoie bucla, e doar pentru ochi.
  expect(document.querySelectorAll('li[aria-hidden="true"]')).toHaveLength(groupPhotos.length);
  expect(document.querySelector<HTMLElement>('img')!.style.getPropertyValue('--crop-x')).toBe('22%');
});

it('pe telefon rămân două coloane', () => {
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  render(<GroupGallery hiddenPhotos={[]} crops={{}} />);
  expect(screen.getAllByRole('list')).toHaveLength(2);
});

it('mișcarea se oprește din buton', () => {
  render(<GroupGallery hiddenPhotos={[]} crops={{}} />);
  const buton = screen.getByRole('button', { name: 'Oprește mișcarea fotografiilor' }), coloane = buton.previousElementSibling!;
  expect(coloane.hasAttribute('data-stopped')).toBe(false);
  fireEvent.click(buton);
  expect([buton.getAttribute('aria-pressed'), coloane.hasAttribute('data-stopped')]).toEqual(['true', true]);
});

it('un clic pe o fotografie o deschide întreagă, iar săgețile trec la celelalte', () => {
  render(<GroupGallery hiddenPhotos={[]} crops={{}} />);
  fireEvent.click(screen.getByRole('button', { name: groupPhotos[1].title }));
  const dialog = within(screen.getByRole('dialog')), poza = () => dialog.getByRole('img').getAttribute('src');
  expect(poza()).toBe(photoSource(groupPhotos[1].id, 'full'));
  expect(dialog.getByText(groupPhotos[1].title)).toBeTruthy();
  expect(dialog.getByText(`2 din ${groupPhotos.length}`)).toBeTruthy();

  fireEvent.click(dialog.getByRole('button', { name: 'Fotografia anterioară' }));
  expect(dialog.getByRole<HTMLButtonElement>('button', { name: 'Fotografia anterioară' }).disabled).toBe(true);
  fireEvent.keyDown(screen.getByRole('dialog'), { key: 'ArrowLeft' });
  expect(poza()).toBe(photoSource(groupPhotos[0].id, 'full'));
  fireEvent.keyDown(screen.getByRole('dialog'), { key: 'ArrowRight' });
  fireEvent.click(dialog.getByRole('button', { name: 'Fotografia următoare' }));
  expect(poza()).toBe(photoSource(groupPhotos[2].id, 'full'));
  fireEvent.click(dialog.getByRole('button', { name: 'Închide fotografia' }));
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('de la tastatură toate fotografiile se văd din butonul de lângă titlu', () => {
  render(<GroupGallery hiddenPhotos={[groupPhotos[0].id]} crops={{}} />);
  deschide();
  expect(within(screen.getByRole('dialog')).getByRole('img').getAttribute('src')).toBe(photoSource(groupPhotos[1].id, 'full'));
});

it('cu prea puține fotografii coloanele stau pe loc, iar fără niciuna galeria lipsește', () => {
  const allExceptLast = groupPhotos.slice(0, -1).map(({ id }) => id), last = groupPhotos.at(-1)!;
  const { rerender } = render(<GroupGallery hiddenPhotos={allExceptLast} crops={{}} />);
  expect(document.querySelectorAll('li')).toHaveLength(1);
  expect(screen.queryByRole('button', { name: 'Oprește mișcarea fotografiilor' })).toBeNull();
  deschide();
  expect(within(screen.getByRole('dialog')).queryByRole('button', { name: 'Fotografia următoare' })).toBeNull();

  rerender(<GroupGallery hiddenPhotos={[...allExceptLast, last.id]} crops={{}} />);
  expect(screen.queryByRole('region', { name: 'Fotografii de la antrenamente' })).toBeNull();
  expect(screen.queryByRole('dialog')).toBeNull();
});
