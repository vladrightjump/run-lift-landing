import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { HttpResponse } from 'msw';
import { afterEach, expect, it, vi } from 'vitest';
import { newEditorialBlock, type PageBlock, type PageDocument } from '../../../../shared/content/sitePages';
import { rpcHandler } from '../../../../../tests/support/handlers';
import { server } from '../../../../../tests/support/vitest.setup';
import { FurnizorSesiuneAdmin } from '../../data/adminSession';
import { AdminPagesTab } from './AdminPagesTab';

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

function deschide() {
  const toast = vi.fn();
  render(<FurnizorSesiuneAdmin token="token-pagini" onAuthError={() => false} showToast={toast}>
    <AdminPagesTab inregistreazaGardaIesire={vi.fn()} />
  </FurnizorSesiuneAdmin>);
  return toast;
}

const buton = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name });
const titlu = () => screen.getByRole<HTMLInputElement>('textbox', { name: 'Titlu' });
const blocuri = () => within(screen.getByRole('list', { name: 'Blocurile paginii' }));
const aspect = { revision: 0, draft: null, published: null, published_at: null } satisfies PageDocument;

type Scriere = { p_token: string; p_page: string; p_revision: number; p_blocks: PageBlock[]; p_publish: boolean };

it('aranjează conținutul și păstrează separarea dintre salvare și publicare', async () => {
  let doc: PageDocument = aspect;
  const scrieri: Scriere[] = [];
  server.use(
    rpcHandler('admin_read_site_page', () => HttpResponse.json(doc)),
    rpcHandler('admin_write_site_page', async ({ request }) => {
      const corp = await request.json() as Scriere;
      scrieri.push(corp);
      doc = { revision: doc.revision + 1, draft: corp.p_blocks,
        published: corp.p_publish ? corp.p_blocks : doc.published,
        published_at: corp.p_publish ? '2026-12-06T22:00:00Z' : doc.published_at };
      return HttpResponse.json(doc);
    }),
  );
  const toast = deschide();
  fireEvent.click(await screen.findByRole('button', { name: 'Adaugă bloc' }));
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: /^Banner/ }));
  expect(buton('Publică').disabled).toBe(true);
  fireEvent.click(buton('Deschide blocul'));
  fireEvent.change(titlu(), { target: { value: 'O dimineață în parc' } });
  fireEvent.click(buton('Mută mai sus'));
  expect(blocuri().getAllByRole('listitem')[0].textContent).toContain('O dimineață în parc');
  fireEvent.click(buton('Mută mai jos'));
  fireEvent.click(buton('Ascunde'));
  expect(blocuri().getByText('Ascuns')).toBeTruthy();
  fireEvent.click(buton('Afișează'));
  fireEvent.click(buton('Previzualizează'));
  const dialog = within(screen.getByRole('dialog', { name: /Previzualizare/ }));
  expect(dialog.getByRole('heading', { name: 'O dimineață în parc' })).toBeTruthy();
  fireEvent.click(dialog.getByRole('button', { name: 'Telefon' }));
  expect(dialog.getByTestId('pages-preview-device').getAttribute('data-device')).toBe('phone');
  fireEvent.click(dialog.getByRole('button', { name: 'Închide' }));
  expect(scrieri).toHaveLength(0);
  fireEvent.click(buton('Salvează ciorna'));
  await screen.findByText('Ciornă salvată');
  expect(doc.published).toBeNull();
  expect(scrieri[0]).toMatchObject({ p_token: 'token-pagini', p_page: 'event', p_revision: 0, p_publish: false });
  fireEvent.click(buton('Publică'));
  fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Confirmă publicarea' }));
  await screen.findByText('Publicată');
  expect(doc.published).toEqual(doc.draft);
  expect(scrieri[1]).toMatchObject({ p_revision: 1, p_publish: true });
  expect(toast).toHaveBeenCalledWith({ kind: 'success', msg: 'Pagina a fost publicată.' });
  fireEvent.click(buton('Elimină'));
  expect(blocuri().queryByText('O dimineață în parc')).toBeNull();
  expect(doc.published?.some(({ kind }) => kind === 'banner')).toBe(true);
});

it('o sesiune concurentă păstrează modificarea locală până când editorul acceptă reîncărcarea', async () => {
  const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
  const banner = { ...newEditorialBlock('banner', 'banner-test'), title: 'Versiune inițială' };
  let doc: PageDocument = { ...aspect, revision: 1, draft: [banner] };
  server.use(
    rpcHandler('admin_read_site_page', () => HttpResponse.json(doc)),
    rpcHandler('admin_write_site_page', () => {
      doc = { ...doc, revision: 2, draft: [{ ...banner, title: 'Versiune din altă sesiune' }] };
      return HttpResponse.json({ message: 'page_conflict' }, { status: 409 });
    }),
  );
  deschide();
  await screen.findByRole('button', { name: 'Selectează Versiune inițială' });
  fireEvent.change(titlu(), { target: { value: 'Textul meu' } });
  fireEvent.click(buton('Salvează ciorna'));
  await screen.findByText(/altă sesiune/);
  expect(buton('Salvează ciorna').disabled).toBe(true);
  fireEvent.click(buton('Reîncarcă pagina'));
  expect(titlu().value).toBe('Textul meu');
  fireEvent.click(buton('Reîncarcă pagina'));
  await waitFor(() => expect(titlu().value).toBe('Versiune din altă sesiune'));
  expect(confirm).toHaveBeenCalledTimes(2);
});
