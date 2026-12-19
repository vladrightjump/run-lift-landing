import { it, expect, afterEach, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { HttpResponse } from 'msw';
import { AdminApp } from './AdminApp';
import { server } from '../../../../tests/support/vitest.setup';
import { rpcHandler } from '../../../../tests/support/handlers';

const TOKEN_KEY = 'runlift_admin_token';
afterEach(() => { vi.restoreAllMocks(); localStorage.removeItem(TOKEN_KEY); });

it('verifică tokenul salvat o dată și deschide Acum', async () => {
  localStorage.setItem(TOKEN_KEY, 'token-salvat');
  const verifica = vi.fn(async ({ request }: { request: Request }) => {
    expect(await request.json()).toEqual({ p_token: 'token-salvat' });
    return HttpResponse.json(true);
  });
  server.use(rpcHandler('admin_check_token', verifica));
  render(<AdminApp />);
  await screen.findByRole('heading', { name: 'Acum', level: 1 });
  expect(verifica).toHaveBeenCalledTimes(1);
  expect(localStorage.getItem(TOKEN_KEY)).toBe('token-salvat');
});

it('un token refuzat este șters înainte de afișarea autentificării', async () => {
  localStorage.setItem(TOKEN_KEY, 'token-salvat');
  server.use(rpcHandler('admin_check_token', () => HttpResponse.json(false)));
  render(<AdminApp />);
  await screen.findByRole('button', { name: 'Intră în cont' });
  expect(localStorage.getItem(TOKEN_KEY)).toBeNull();
  expect(screen.getByText('Sesiunea a expirat. Intră din nou în cont.')).toBeDefined();
});

it('o verificare indisponibilă cere autentificarea și păstrează tokenul', async () => {
  localStorage.setItem(TOKEN_KEY, 'token-salvat');
  server.use(rpcHandler('admin_check_token', () => HttpResponse.text('indisponibil', { status: 500 })));
  render(<AdminApp />);
  await screen.findByRole('button', { name: 'Intră în cont' });
  expect(localStorage.getItem(TOKEN_KEY)).toBe('token-salvat');
  expect(screen.getByText('Acces doar pentru organizatori.')).toBeDefined();
});

it('un corp RPC gol păstrează refuzul falsy al verificării vechi', async () => {
  localStorage.setItem(TOKEN_KEY, 'token-salvat');
  server.use(rpcHandler('admin_check_token', () => new HttpResponse('', { status: 200 })));
  render(<AdminApp />);
  await waitFor(() => expect(screen.getByRole('button', { name: 'Intră în cont' })).toBeDefined());
  expect(localStorage.getItem(TOKEN_KEY)).toBeNull();
});

it('închide panoul când o altă filă înlocuiește sesiunea', async () => {
  localStorage.setItem(TOKEN_KEY, 'prima');
  server.use(rpcHandler('admin_check_token', () => HttpResponse.json(true)));
  render(<AdminApp />);
  await screen.findByRole('heading', { name: 'Acum', level: 1 });
  localStorage.setItem(TOKEN_KEY, 'alta');
  act(() => { window.dispatchEvent(new StorageEvent('storage', { key: TOKEN_KEY })); });
  await screen.findByRole('button', { name: 'Intră în cont' });
  expect(localStorage.getItem(TOKEN_KEY)).toBe('alta');
});

/**
 * Rulează `schimba` imediat ce panoul ia locul ecranului de verificare. Observatorul
 * e chemat după desenare, dar înaintea efectelor React, adică exact în golul în care
 * panoul se vede și ascultătorul de `storage` încă nu e pus.
 */
const laAparitiaPanoului = (schimba: () => void) => {
  const observator = new MutationObserver(() => {
    if (screen.queryByText('Se verifică sesiunea…')) return;
    observator.disconnect();
    schimba();
    window.dispatchEvent(new StorageEvent('storage', { key: TOKEN_KEY }));
  });
  observator.observe(document.body, { childList: true, subtree: true });
};

it.each([
  ['înlocuită', 'alta', () => localStorage.setItem(TOKEN_KEY, 'alta')],
  ['închisă', null, () => localStorage.removeItem(TOKEN_KEY)],
])('închide panoul când sesiunea e %s înainte ca ascultătorul să fie pus', async (_, ramas, schimba) => {
  localStorage.setItem(TOKEN_KEY, 'prima');
  server.use(rpcHandler('admin_check_token', () => HttpResponse.json(true)));
  render(<AdminApp />);
  await screen.findByText('Se verifică sesiunea…');
  laAparitiaPanoului(schimba);
  await screen.findByRole('button', { name: 'Intră în cont' });
  expect(localStorage.getItem(TOKEN_KEY)).toBe(ramas);
});

const autentifica = async () => {
  server.use(rpcHandler('admin_login', () => HttpResponse.json('nou')));
  render(<AdminApp />);
  await screen.findByRole('button', { name: 'Intră în cont' });
  fireEvent.change(screen.getByLabelText('Utilizator'), { target: { value: 'ana' } });
  fireEvent.change(screen.getByLabelText('Parolă'), { target: { value: 'secret' } });
  fireEvent.click(screen.getByRole('button', { name: 'Intră în cont' }));
  await screen.findByRole('heading', { name: 'Acum', level: 1 });
  // Lasă efectele să ruleze: o închidere greșită ar veni abia după desenare.
  await act(async () => {});
};
const refuza = () => { throw new DOMException('blocat', 'SecurityError'); };

it('autentificarea rămâne deschisă când browserul blochează stocarea', async () => {
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(refuza);
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(refuza);
  await autentifica();
  expect(screen.getByRole('heading', { name: 'Acum', level: 1 })).toBeDefined();
});

it('autentificarea rămâne deschisă când tokenul nou nu încape și rămâne cel vechi', async () => {
  server.use(rpcHandler('admin_check_token', () => HttpResponse.text('indisponibil', { status: 500 })));
  localStorage.setItem(TOKEN_KEY, 'vechi');
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(refuza);
  await autentifica();
  expect(screen.getByRole('heading', { name: 'Acum', level: 1 })).toBeDefined();
  expect(localStorage.getItem(TOKEN_KEY)).toBe('vechi');
});
