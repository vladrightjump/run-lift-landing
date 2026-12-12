import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { HttpResponse } from 'msw';
import { afterEach, expect, it, vi } from 'vitest';
import { rpcHandler } from '../../../../../tests/support/handlers';
import { server } from '../../../../../tests/support/vitest.setup';
import { FurnizorSesiuneAdmin } from '../../data/adminSession';
import { AdminPagesTab } from './AdminPagesTab';

const program = {
  version: 1,
  title: 'Pregătire HYROX',
  source: 'Date de test',
  sourceStart: '2026-09-07',
  weeks: [{
    title: 'Pregătire',
    days: [
      { status: 'training', title: 'Alergare', blocks: [{ title: 'Intervale', text: '4 × 400 m', videos: [] }] },
      ...Array.from({ length: 6 }, () => ({ status: 'rest', title: '', blocks: [] })),
    ],
  }],
};
const documentGol = { revision: 0, draft: null, published: null, published_at: null };
type Scriere = {
  p_token: string;
  p_revision: number;
  p_program: typeof program | null;
  p_action: 'draft' | 'publish' | 'withdraw';
};
const buton = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name });
const textProgram = () => screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Conținut JSON' });

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

function deschide() {
  const toast = vi.fn();
  render(<FurnizorSesiuneAdmin token="token-program" onAuthError={() => false} showToast={toast}>
    <AdminPagesTab inregistreazaGardaIesire={vi.fn()} />
  </FurnizorSesiuneAdmin>);
  fireEvent.change(screen.getByRole('combobox', { name: 'Pagină' }), { target: { value: 'online' } });
  fireEvent.click(buton('Program HYROX'));
}

it('importă, previzualizează, salvează și publică documentul separat de vitrină', async () => {
  let doc: { revision: number; draft: typeof program | null; published: typeof program | null; published_at: string | null } = documentGol;
  const scrieri: Scriere[] = [];
  const scriePagina = vi.fn();
  server.use(
    rpcHandler('admin_read_site_page', () => HttpResponse.json(documentGol)),
    rpcHandler('admin_read_online_program', () => HttpResponse.json(doc)),
    rpcHandler('admin_write_site_page', scriePagina),
    rpcHandler('admin_write_online_program', async ({ request }) => {
      const write = await request.json() as Scriere;
      scrieri.push(write);
      doc = {
        revision: doc.revision + 1,
        draft: write.p_program ?? doc.draft,
        published: write.p_action === 'draft' ? doc.published : write.p_program,
        published_at: write.p_action === 'publish' ? '2026-12-11T07:00:00Z' : null,
      };
      return HttpResponse.json(doc);
    }),
  );

  deschide();
  await screen.findByText('Program ascuns');
  const file = new File([JSON.stringify(program)], 'hyrox.json', { type: 'application/json' });
  Object.defineProperty(file, 'text', { value: async () => JSON.stringify(program) });
  fireEvent.change(screen.getByLabelText('Importă fișier JSON'), { target: { files: [file] } });
  await waitFor(() => expect(buton('Previzualizează programul').disabled).toBe(false));
  fireEvent.click(buton('Previzualizează programul'));
  const preview = within(screen.getByRole('dialog', { name: 'Previzualizare program' }));
  expect(preview.getByRole('heading', { name: program.title })).toBeTruthy();
  fireEvent.click(preview.getByRole('button', { name: 'Închide previzualizarea' }));

  fireEvent.click(buton('Salvează ciorna'));
  await screen.findByText('Ciornă salvată');
  expect(doc.published).toBeNull();
  expect(scrieri[0]).toEqual({ p_token: 'token-program', p_revision: 0, p_program: program, p_action: 'draft' });

  fireEvent.click(buton('Publică programul'));
  const publica = within(screen.getByRole('alertdialog', { name: 'Publici programul?' }));
  expect(publica.getByText(/numai sportivilor cu acces online activ/)).toBeTruthy();
  expect(scrieri).toHaveLength(1);
  fireEvent.click(publica.getByRole('button', { name: 'Confirmă publicarea' }));
  await screen.findByText('Program publicat');
  expect(doc.published).toEqual(program);

  fireEvent.click(buton('Retrage programul'));
  const retrage = within(screen.getByRole('alertdialog', { name: 'Retragi programul?' }));
  fireEvent.click(retrage.getByRole('button', { name: 'Confirmă retragerea' }));
  await screen.findByText('Program ascuns');
  expect(doc.draft).toEqual(program);
  expect(scrieri.map(({ p_revision, p_action }) => [p_revision, p_action])).toEqual([[0, 'draft'], [1, 'publish'], [2, 'withdraw']]);
  expect(scriePagina).not.toHaveBeenCalled();
});

it('permite păstrarea unei ciorne cu zile neverificate și protejează textul local la conflict', async () => {
  const doc = { ...documentGol, revision: 3 };
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
  server.use(
    rpcHandler('admin_read_site_page', () => HttpResponse.json(documentGol)),
    rpcHandler('admin_read_online_program', () => HttpResponse.json(doc)),
    rpcHandler('admin_write_online_program', () => HttpResponse.json({ message: 'program_conflict' }, { status: 409 })),
  );
  deschide();
  await screen.findByText('Program ascuns');
  fireEvent.change(textProgram(), { target: { value: '{' } });
  expect(screen.getByText('Fișierul sau textul trebuie să conțină un program JSON valid.')).toBeTruthy();
  expect(buton('Salvează ciorna').disabled).toBe(true);

  const incomplet = structuredClone(program);
  incomplet.weeks[0].days[2].status = 'unverified';
  const text = JSON.stringify(incomplet);
  fireEvent.change(textProgram(), { target: { value: text } });
  expect(buton('Publică programul').disabled).toBe(true);
  expect(buton('Salvează ciorna').disabled).toBe(false);

  fireEvent.click(buton('Vitrină'));
  expect(confirm).toHaveBeenCalledTimes(1);
  expect(textProgram().value).toBe(text);
  fireEvent.click(buton('Salvează ciorna'));
  await screen.findByText(/altă sesiune/);
  expect(textProgram().value).toBe(text);
  expect(buton('Salvează ciorna').disabled).toBe(true);
});
