import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { newEditorialBlock, type PageBlock, type PageDocument } from '../../../../shared/content/sitePages';
import { rpcHandler } from '../../../../../tests/support/handlers';
import { server } from '../../../../../tests/support/vitest.setup';
import { FurnizorSesiuneAdmin } from '../../data/adminSession';
import { AdminPagesTab } from './AdminPagesTab';

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

function deschide(page: 'event' | 'group' = 'event') {
  const toast = vi.fn();
  render(<FurnizorSesiuneAdmin token="token-pagini" onAuthError={() => false} showToast={toast}>
    <AdminPagesTab inregistreazaGardaIesire={vi.fn()} />
  </FurnizorSesiuneAdmin>);
  if (page === 'event') fireEvent.change(screen.getByRole('combobox', { name: 'Pagină' }), { target: { value: page } });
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

it('schimbă homepage-ul separat de ciornă și confirmă refacerea structurii', async () => {
  const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
  const scrieri: unknown[] = [];
  server.use(
    rpcHandler('admin_read_site_page', () => HttpResponse.json({ ...aspect, homepage_mode: 'race' })),
    rpcHandler('admin_set_homepage_mode', async ({ request }) => {
      scrieri.push(await request.json());
      if (scrieri.length === 1) return HttpResponse.json({ message: 'failed' }, { status: 500 });
      return HttpResponse.json(null);
    }),
  );
  const toast = deschide('group');
  const mode = await screen.findByRole('combobox', { name: 'Pagina principală a site-ului' });
  fireEvent.change(mode, { target: { value: 'community' } });
  fireEvent.click(buton('Aplică pagina principală'));
  await screen.findByRole('alert');
  expect(screen.getByText('Activă acum · Calendar curse')).toBeTruthy();
  fireEvent.click(buton('Aplică pagina principală'));
  await screen.findByText('Activă acum · Grupul de antrenament');
  expect(scrieri).toEqual(Array(2).fill({ p_token: 'token-pagini', p_mode: 'community' }));
  expect(toast).toHaveBeenCalledWith({ kind: 'success', msg: 'Pagina principală a fost schimbată.' });
  fireEvent.click(blocuri().getByRole('button', { name: /Cardul antrenamentului/ }));
  fireEvent.click(buton('Elimină'));
  fireEvent.click(buton('Refă structura implicită'));
  expect(blocuri().queryByRole('button', { name: /Cardul antrenamentului/ })).toBeNull();
  fireEvent.click(buton('Refă structura implicită'));
  expect(blocuri().getByRole('button', { name: /Cardul antrenamentului/ })).toBeTruthy();
  expect(confirm).toHaveBeenCalledTimes(2);
});

describe('setările Run + Lift', () => {
  const selectSettings = () => fireEvent.change(screen.getByRole('combobox', { name: 'Pagină' }), { target: { value: 'group-settings' } });
  const heading = () => screen.getByRole<HTMLInputElement>('textbox', { name: 'Titlul peste video' });

  it('publică textul și încadrarea fotografiei în aceeași revizie', async () => {
    const writes: unknown[] = [];
    server.use(rpcHandler('admin_set_group_home_settings', async ({ request }) => {
      const body = await request.json() as { p_settings: unknown };
      writes.push(body);
      return HttpResponse.json({ revision: 1, settings: body.p_settings });
    }));
    const toast = deschide('group');
    selectSettings();
    await screen.findByRole('textbox', { name: 'Titlul peste video' });
    const save = buton('Salvează și publică');
    expect(save.disabled).toBe(true);

    const link = screen.getByRole('textbox', { name: /Program online/ });
    fireEvent.change(link, { target: { value: 'program-fără-adresă' } });
    expect(save.disabled).toBe(true);
    fireEvent.change(link, { target: { value: ' /antrenament ' } });
    fireEvent.change(heading(), { target: { value: 'Ne antrenăm împreună' } });
    fireEvent.change(screen.getByRole('textbox', { name: 'Descriere' }), { target: { value: 'Ne vedem în parc.' } });
    fireEvent.change(screen.getByLabelText('Fotografie din carusel'), { target: { value: 'park-kettlebell-lift' } });
    const vertical = screen.getByRole<HTMLInputElement>('slider', { name: /Sus–jos/ });
    fireEvent.change(vertical, { target: { value: '20' } });
    fireEvent.click(buton('Centrează'));
    expect(vertical.value).toBe('50');
    fireEvent.click(buton('Încadrarea inițială'));
    expect(vertical.value).toBe('72');
    fireEvent.change(vertical, { target: { value: '21' } });

    fireEvent.click(save);
    await waitFor(() => expect(toast).toHaveBeenCalledWith({ kind: 'success', msg: 'Setările paginii au fost publicate.' }));
    expect(save.disabled).toBe(true);
    expect(writes).toEqual([expect.objectContaining({ p_token: 'token-pagini', p_revision: 0,
      p_settings: expect.objectContaining({ heading: 'Ne antrenăm împreună', intro: 'Ne vedem în parc.', programUrl: '/antrenament',
        crops: { 'park-kettlebell-lift': { x: 50, y: 21, zoom: 100 } },
      }),
    })]);
  });

  it('reîncearcă încărcarea și păstrează ciorna după un conflict de revizie', async () => {
    let reads = 0;
    server.use(
      rpcHandler('public_group_home_settings', () => ++reads === 1
        ? HttpResponse.json({ message: 'load_failed' }, { status: 500 })
        : HttpResponse.json({ revision: 3, settings: { heading: 'Versiunea anterioară' } })),
      rpcHandler('admin_set_group_home_settings', () => HttpResponse.json({ message: 'group_settings_conflict' }, { status: 409 })),
    );
    deschide('group');
    selectSettings();
    fireEvent.click(await screen.findByRole('button', { name: 'Reîncarcă' }));
    await screen.findByDisplayValue('Versiunea anterioară');
    fireEvent.change(heading(), { target: { value: 'Versiunea mea' } });
    fireEvent.click(buton('Salvează și publică'));
    await screen.findByText(/modificate în altă sesiune/);
    expect(heading().value).toBe('Versiunea mea');

    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    fireEvent.change(screen.getByRole('combobox', { name: 'Pagină' }), { target: { value: 'event' } });
    expect(confirm).toHaveBeenCalled();
    expect(heading().value).toBe('Versiunea mea');
  });
});
