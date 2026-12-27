import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { HttpResponse } from 'msw';
import { afterEach, expect, it, vi } from 'vitest';
import { rpcHandler } from '../../../../../tests/support/handlers';
import { server } from '../../../../../tests/support/vitest.setup';
import { FurnizorSesiuneAdmin } from '../../data/adminSession';
import { EcranPaginaPrincipala } from './EcranPaginaPrincipala';

/** Drumul bun, până pe site, e în `tests/e2e/pagina-principala.spec.ts`. */
afterEach(cleanup);

const randeaza = () => render(
  <FurnizorSesiuneAdmin token="tok" onAuthError={() => false} showToast={vi.fn()}>
    <EcranPaginaPrincipala inregistreazaGardaIesire={vi.fn()} />
  </FurnizorSesiuneAdmin>
);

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
