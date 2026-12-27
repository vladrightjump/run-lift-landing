import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { HttpResponse } from 'msw';
import { afterEach, expect, it, vi } from 'vitest';
import { deferred } from '../../../../../tests/support/deferred';
import { rpcHandler } from '../../../../../tests/support/handlers';
import { server } from '../../../../../tests/support/vitest.setup';
import { FurnizorSesiuneAdmin } from '../../data/adminSession';
import { EcranPaginaPrincipala } from './EcranPaginaPrincipala';

/** Drumul bun, până pe site, e în `tests/e2e/pagina-principala.spec.ts`. */
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

function randeaza() {
  let garda: (() => boolean) | null = null;
  render(<FurnizorSesiuneAdmin token="tok" onAuthError={() => false} showToast={vi.fn()}>
    <EcranPaginaPrincipala inregistreazaGardaIesire={noua => { garda = noua; }} />
  </FurnizorSesiuneAdmin>);
  return { potiPleca: () => garda?.() ?? true };
}

it('la un refuz spune că pagina n-a fost schimbată și o arată pe cea activă', async () => {
  server.use(
    rpcHandler('public_homepage', () => HttpResponse.json({ homepage_mode: 'community' })),
    rpcHandler('admin_set_homepage_mode', () => HttpResponse.json({ message: 'refuz' }, { status: 500 })),
  );
  randeaza();
  const alegere = await screen.findByRole('combobox', { name: 'Pagina principală a site-ului' });
  fireEvent.change(alegere, { target: { value: 'race' } });
  fireEvent.click(screen.getByRole('button', { name: 'Aplică pagina principală' }));
  expect((await screen.findByRole('alert')).textContent).toMatch(/nu a putut fi schimbată/);
  expect(screen.getByText('Activă acum · Grupul de antrenament')).toBeTruthy();
});

it('o citire picată se poate relua', async () => {
  let pica = true;
  server.use(rpcHandler('public_homepage', () => pica
    ? HttpResponse.json({ message: 'pană' }, { status: 500 })
    : HttpResponse.json({ homepage_mode: 'race' })));
  randeaza();
  const reia = await screen.findByRole('button', { name: 'Reîncarcă' });
  pica = false;
  fireEvent.click(reia);
  await waitFor(() => expect(screen.getByText('Activă acum · Calendar curse')).toBeTruthy());
});

it('nu lasă ecranul cât timp se scrie alegerea', async () => {
  const raspuns = deferred<void>();
  server.use(
    rpcHandler('public_homepage', () => HttpResponse.json({ homepage_mode: 'community' })),
    rpcHandler('admin_set_homepage_mode', async () => { await raspuns.promise; return HttpResponse.json(null); }),
  );
  const { potiPleca } = randeaza();
  fireEvent.change(await screen.findByRole('combobox', { name: 'Pagina principală a site-ului' }), { target: { value: 'race' } });
  expect(potiPleca()).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: 'Aplică pagina principală' }));
  expect(potiPleca()).toBe(false);
  raspuns.resolve();
  await screen.findByText('Activă acum · Calendar curse');
  expect(potiPleca()).toBe(true);
});

it('întreabă înainte să piardă setările nesalvate', async () => {
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
  const { potiPleca } = randeaza();
  fireEvent.change(await screen.findByRole('textbox', { name: 'Descriere' }), { target: { value: 'Text nou' } });
  expect(potiPleca()).toBe(false);
  expect(confirm).toHaveBeenCalledTimes(1);
});
