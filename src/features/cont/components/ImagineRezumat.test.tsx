import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { deferred } from '../../../../tests/support/deferred';
import { deseneazaRezumat } from '../lib/imagineRezumat';
import { ImagineRezumat } from './ImagineRezumat';

// jsdom nu desenează pe canvas; desenul real se verifică în `tests/e2e/accounts.spec.ts`.
vi.mock('../lib/imagineRezumat', () => ({ deseneazaRezumat: vi.fn() }));

const deseneaza = vi.mocked(deseneazaRezumat);
const cifre = [{ valoare: '44', text: 'antrenamente' }, { valoare: '7', text: 'realizări' }];
const desen = { adresa: 'data:image/png;base64,AA==', fisier: new File(['png'], 'rezumat.png', { type: 'image/png' }) };

const deschide = () => {
  const onInchide = vi.fn();
  return { onInchide, ...render(<ImagineRezumat cifre={cifre} prenume="Ana" onInchide={onInchide} />) };
};
const telefon = (share: () => Promise<void>) => {
  const trimite = vi.fn<(date: ShareData) => Promise<void>>(share);
  vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { canShare: () => true, share: trimite }));
  return trimite;
};
const buton = async (name: string) => {
  const gasit = await screen.findByRole<HTMLButtonElement>('button', { name });
  await waitFor(() => expect(gasit.disabled).toBe(false));
  return gasit;
};

beforeEach(() => { deseneaza.mockReset().mockResolvedValue(desen); });
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

it('cât se desenează, butonul e inactiv și starea e anunțată', async () => {
  const asteptare = deferred<typeof desen>();
  deseneaza.mockReturnValue(asteptare.promise);
  telefon(async () => {});
  deschide();
  expect(screen.getByRole('status').textContent).toBe('Se desenează imaginea…');
  expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Trimite' }).disabled).toBe(true);

  asteptare.resolve(desen);
  await buton('Trimite');
  expect(screen.getByRole('status').textContent).toBe('');
  expect(screen.getByRole<HTMLImageElement>('img').src).toBe(desen.adresa);
  expect(screen.getByText('Sau ține apăsat pe imagine ca s-o salvezi.')).toBeDefined();
});

it('pe un telefon care primește fișiere, o apăsare trimite o dată imaginea, gata dinainte', async () => {
  const share = telefon(async () => {});
  deschide();
  const trimite = await buton('Trimite');
  expect(share).not.toHaveBeenCalled();
  fireEvent.click(trimite);
  // Fără așteptare: trimiterea pornește chiar din apăsare.
  expect(share).toHaveBeenCalledTimes(1);
  const { files } = share.mock.calls[0][0];
  expect(files).toHaveLength(1);
  expect(files![0]).toBe(desen.fisier);
  expect(deseneaza).toHaveBeenCalledTimes(1);
});

it('dacă omul închide foaia de trimitere, dialogul rămâne, fără eroare', async () => {
  const share = telefon(() => Promise.reject(new DOMException('Share canceled', 'AbortError')));
  const { onInchide } = deschide();
  fireEvent.click(await buton('Trimite'));
  await expect(share.mock.results[0].value).rejects.toThrow('Share canceled');
  await buton('Trimite');
  expect(screen.getByRole('img')).toBeDefined();
  expect(screen.queryByRole('alert')).toBeNull();
  expect(onInchide).not.toHaveBeenCalled();
});

it('fără trimitere de fișiere, apăsarea descarcă imaginea', async () => {
  const creeaza = vi.fn(() => 'blob:imagine');
  vi.stubGlobal('URL', Object.assign(Object.create(URL), { createObjectURL: creeaza, revokeObjectURL: vi.fn() }));
  const descarcate: string[] = [];
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    descarcate.push(`${this.href} ${this.download}`);
  });
  deschide();
  const descarca = await buton('Descarcă');
  expect(screen.queryByRole('button', { name: 'Trimite' })).toBeNull();
  expect(descarcate).toEqual([]);
  fireEvent.click(descarca);
  expect(creeaza).toHaveBeenCalledWith(desen.fisier);
  expect(descarcate).toEqual(['blob:imagine rezumat.png']);
});

it('dacă desenarea eșuează, o spune și nu lasă trimiterea; redeschiderea desenează din nou', async () => {
  telefon(async () => {});
  deseneaza.mockRejectedValueOnce(new Error('canvas'));
  const { unmount } = deschide();
  expect((await screen.findByRole('alert')).textContent).toBe('Imaginea nu s-a putut face. Închide și încearcă din nou.');
  expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Trimite' }).disabled).toBe(true);
  expect(screen.queryByRole('img')).toBeNull();

  unmount();
  deschide();
  await buton('Trimite');
  expect(deseneaza).toHaveBeenCalledTimes(2);
});

it('„Închide” închide dialogul', () => {
  const { onInchide } = deschide();
  fireEvent.click(screen.getByRole('button', { name: 'Închide' }));
  expect(onInchide).toHaveBeenCalledTimes(1);
});
