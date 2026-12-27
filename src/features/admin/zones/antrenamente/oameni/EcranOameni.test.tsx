import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { HttpResponse } from 'msw';
import { expect, it, vi } from 'vitest';
import { inscriereOm, oameniBrowser } from '../../../../../../tests/support/builders/oameni';
import { salaBrowser } from '../../../../../../tests/support/builders/salaBrowser';
import { rpcHandler } from '../../../../../../tests/support/handlers';
import { server } from '../../../../../../tests/support/vitest.setup';
import { FurnizorSesiuneAdmin } from '../../../data/adminSession';
import { EcranOameni } from './EcranOameni';

type Cerere = { p_token: string; p_inscrieri: string[]; p_membru: string | null };

function randeaza(start = oameniBrowser()) {
  let date = start;
  const cereri: Cerere[] = [];
  const control = { refuza: '' };
  const showToast = vi.fn();
  server.use(
    rpcHandler('admin_sala_date', () => HttpResponse.json(salaBrowser(new Date('2026-10-07T09:00:00Z')))),
    rpcHandler('admin_oameni', () => HttpResponse.json(date)),
    rpcHandler('admin_leaga_inscrieri', async ({ request }) => {
      const cerere = await request.json() as Cerere;
      cereri.push(cerere);
      if (control.refuza) return HttpResponse.json({ message: control.refuza }, { status: 400 });
      date = { ...date, inscrieri: date.inscrieri.map((i) => (cerere.p_inscrieri.includes(i.id) ? { ...i, membru: cerere.p_membru } : i)) };
      return new HttpResponse(null, { status: 204 });
    }),
  );
  render(<FurnizorSesiuneAdmin token="tok" onAuthError={() => false} showToast={showToast}><EcranOameni /></FurnizorSesiuneAdmin>);
  return { cereri, control, showToast };
}
const apasa = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const sectiune = (name: RegExp | string) => within(screen.getByRole('region', { name }));

it('confirmă o pereche propusă, iar omul trece la cei legați', async () => {
  const { cereri } = randeaza();
  fireEvent.click(await screen.findByRole('button', { name: 'Leagă Rusu Ana de Ana Rusu' }));
  await screen.findByRole('button', { name: 'Legați (2)' });
  expect(cereri).toEqual([{ p_token: 'tok', p_inscrieri: ['i1'], p_membru: 'm0' }]);
  expect(sectiune('De legat').getByText(/Nicio pereche sigură/)).toBeTruthy();
  expect(sectiune('Toți oamenii').getByText(/ediția 6 · în grup ca „Ana Rusu”/)).toBeTruthy();
});

it('leagă de mână toate înscrierile omului, din oricare parte', async () => {
  const { cereri } = randeaza();
  fireEvent.click(await screen.findByRole('button', { name: 'Leagă Elena Vieru' }));
  fireEvent.change(screen.getByRole('searchbox', { name: 'Caută perechea' }), { target: { value: 'lungu' } });
  apasa(/^Alege Maria Lungu/);
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(cereri[0]).toMatchObject({ p_inscrieri: ['i3', 'i4'], p_membru: 'm2' });

  await waitFor(() => expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Leagă Ana Rusu' }).disabled).toBe(false));
  apasa('Leagă Ana Rusu');
  expect(within(screen.getByRole('dialog')).getAllByRole('listitem')).toHaveLength(1);
  apasa(/^Alege Rusu Ana, ediția 6 · i1@exemplu.md/);
  await waitFor(() => expect(cereri[1]).toMatchObject({ p_inscrieri: ['i1'], p_membru: 'm0' }));
});

it('dezleagă și spune de ce a refuzat serverul', async () => {
  const { cereri, control, showToast } = randeaza();
  control.refuza = 'inscriere_legata';
  fireEvent.click(await screen.findByRole('button', { name: 'Leagă Rusu Ana de Ana Rusu' }));
  await waitFor(() => expect(showToast).toHaveBeenCalledWith({ kind: 'error', msg: expect.stringContaining('Dezleagă-l întâi') }));
  control.refuza = '';
  await waitFor(() => expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Dezleagă Ceban Ion' }).disabled).toBe(false));
  apasa('Dezleagă Ceban Ion');
  await screen.findByRole('button', { name: 'Leagă Ceban Ion de Ion Ceban' });
  expect(cereri[1]).toMatchObject({ p_inscrieri: ['i2'], p_membru: null });
});

it('arată zilele de naștere care vin și ordonează după ele', async () => {
  randeaza();
  const zile = within(await screen.findByRole('region', { name: 'Zile de naștere' }));
  expect(zile.getAllByRole('listitem').map((r) => r.textContent)).toEqual([
    '9 octombrieMaria Lungupeste 2 zile · anul nu e știut · în grup',
    '18 octombrieRusu Anapeste 11 zile · împlinește 32 de ani · doar la evenimente',
    '2 noiembrieCeban Ionpeste 26 de zile · împlinește 36 de ani · în grup',
  ]);
  apasa('După ziua de naștere');
  const toti = sectiune('Toți oamenii');
  expect(toti.getAllByRole('listitem').map((r) => r.querySelector('strong')?.textContent)).toEqual(['Maria Lungu', 'Rusu Ana', 'Ceban Ion', 'Elena Vieru']);
  expect(toti.getByText(/3 oameni nu au zi de naștere/)).toBeTruthy();
  expect(toti.getByText(/a scris și/)).toBeTruthy();
});

it('caută după telefon și filtrează', async () => {
  const inscrieri = [inscriereOm('a', 'Ana Dima', { telefon: '069111222' }), inscriereOm('b', 'Dan Lupu', { telefon: '069333444' })];
  randeaza({ inscrieri, zile_grup: [] });
  fireEvent.change(await screen.findByRole('searchbox', { name: 'Caută un om' }), { target: { value: '333444' } });
  const toti = sectiune('Toți oamenii');
  expect(toti.getAllByRole('listitem')).toHaveLength(1);
  apasa('Legați (0)');
  expect(toti.getByText('Nimeni nu se potrivește.')).toBeTruthy();
  expect(sectiune('Zile de naștere').getByText('Nicio dată știută încă.')).toBeTruthy();
});

it('o listă care nu se încarcă se poate cere din nou', async () => {
  server.use(rpcHandler('admin_sala_date', () => HttpResponse.json(salaBrowser())), rpcHandler('admin_oameni', () => HttpResponse.json({}, { status: 500 })));
  render(<FurnizorSesiuneAdmin token="tok" onAuthError={() => false} showToast={vi.fn()}><EcranOameni /></FurnizorSesiuneAdmin>);
  await screen.findByRole('alert');
  server.use(rpcHandler('admin_oameni', () => HttpResponse.json(oameniBrowser())));
  apasa('Reîncearcă');
  await screen.findByRole('heading', { name: 'Toți oamenii' });
});
