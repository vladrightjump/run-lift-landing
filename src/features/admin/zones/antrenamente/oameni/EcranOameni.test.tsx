import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { HttpResponse } from 'msw';
import { expect, it, vi } from 'vitest';
import { inscriereOm, oameniBrowser } from '../../../../../../tests/support/builders/oameni';
import { salaBrowser } from '../../../../../../tests/support/builders/salaBrowser';
import { rpcHandler } from '../../../../../../tests/support/handlers';
import { server } from '../../../../../../tests/support/vitest.setup';
import { FurnizorSesiuneAdmin } from '../../../data/adminSession';
import { EcranOameni } from './EcranOameni';

type CerereZi = { p_inscrieri: string[]; p_membru: string | null; p_era: unknown; p_zi: number | null; p_luna: number | null; p_an: number | null };
type Cerere = { p_token: string; p_inscrieri: string[]; p_membru: string };

function randeaza(start = oameniBrowser()) {
  let date = start;
  const cereri: (Cerere & { functie: string })[] = [];
  const scrie = (functie: string, dupa: (c: Cerere) => string | null) => rpcHandler(functie, async ({ request }) => {
    const cerere = await request.json() as Cerere;
    cereri.push({ functie, ...cerere });
    if (control.refuza) return HttpResponse.json({ message: control.refuza }, { status: 400 });
    date = { ...date, inscrieri: date.inscrieri.map((i) => (cerere.p_inscrieri.includes(i.id) ? { ...i, membru: dupa(cerere) } : i)) };
    return new HttpResponse(null, { status: 204 });
  });
  const zile: CerereZi[] = [];
  const control = { refuza: '' };
  const showToast = vi.fn();
  server.use(
    rpcHandler('admin_sala_date', () => HttpResponse.json(salaBrowser(new Date('2026-10-07T09:00:00Z')))),
    rpcHandler('admin_oameni', () => HttpResponse.json(date)),
    scrie('admin_leaga_inscrieri', (c) => c.p_membru),
    scrie('admin_dezleaga_inscrieri', () => null),
    rpcHandler('admin_oameni_zi_nastere', async ({ request }) => {
      const corp = await request.json() as CerereZi;
      zile.push(corp);
      if (control.refuza) return HttpResponse.json({ message: control.refuza }, { status: 400 });
      const zi = corp.p_zi === null ? null : { zi: corp.p_zi, luna: corp.p_luna!, an: corp.p_an };
      date = corp.p_membru
        ? { ...date, zile_grup: [...date.zile_grup.filter((z) => z.membru !== corp.p_membru), ...(zi ? [{ membru: corp.p_membru, ...zi }] : [])] }
        : { ...date, inscrieri: date.inscrieri.map((i) => (corp.p_inscrieri.includes(i.id) ? { ...i, zi_organizator: zi } : i)) };
      return new HttpResponse(null, { status: 204 });
    }),
  );
  render(<FurnizorSesiuneAdmin token="tok" onAuthError={() => false} showToast={showToast}><EcranOameni /></FurnizorSesiuneAdmin>);
  return { cereri, zile, control, showToast };
}
const apasa = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const sectiune = (name: RegExp | string) => within(screen.getByRole('region', { name }));

it('confirmă o pereche propusă, iar omul trece la cei legați', async () => {
  const { cereri } = randeaza();
  fireEvent.click(await screen.findByRole('button', { name: 'Leagă Rusu Ana de Ana Rusu' }));
  await screen.findByRole('button', { name: 'Legați (2)' });
  expect(cereri).toEqual([{ functie: 'admin_leaga_inscrieri', p_token: 'tok', p_inscrieri: ['i1'], p_membru: 'm0' }]);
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
  fireEvent.click(await screen.findByRole('button', { name: 'Alt membru pentru Rusu Ana' }));
  // Cel mai potrivit membru stă primul în listă.
  expect(within(screen.getByRole('dialog')).getAllByRole('listitem')[0].textContent).toContain('același nume');
  apasa(/^Alege Ana Rusu/);
  await waitFor(() => expect(showToast).toHaveBeenCalledWith({ kind: 'error', msg: expect.stringContaining('verifică legătura') }));
  await waitFor(() => expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Renunță' }).disabled).toBe(false));
  apasa('Renunță');
  control.refuza = '';
  await waitFor(() => expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Dezleagă Ceban Ion' }).disabled).toBe(false));
  apasa('Dezleagă Ceban Ion');
  await screen.findByRole('button', { name: 'Leagă Ceban Ion de Ion Ceban' });
  expect(cereri[1]).toMatchObject({ functie: 'admin_dezleaga_inscrieri', p_inscrieri: ['i2'], p_membru: 'm1' });
});

const scrieZiua = (zi: string, luna: string, an: string) => {
  fireEvent.change(screen.getByLabelText('Zi'), { target: { value: zi } });
  fireEvent.change(screen.getByLabelText('Lună'), { target: { value: luna } });
  fireEvent.change(screen.getByLabelText('An, dacă îl știi'), { target: { value: an } });
};
const salveaza = () => screen.getByRole<HTMLButtonElement>('button', { name: 'Salvează' });

it('adaugă ziua de naștere unui membru, chiar fără an, și spune când urmează o urare', async () => {
  const { zile } = randeaza();
  fireEvent.click(await screen.findByRole('button', { name: 'Zi de naștere Maria Lungu' }));
  expect(screen.getByRole('dialog').textContent).toContain('botul îl felicită în grup');
  scrieZiua('9', '10', '1995');
  fireEvent.click(salveaza());
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(zile.shift()).toMatchObject({ p_membru: 'm2', p_era: { zi: 9, luna: 10, an: null }, p_an: 1995 });
  apasa(/^Zi de naștere Dan Fără Cont/);
  scrieZiua('1', '2', '');
  expect(screen.getByRole('dialog').textContent).toContain('n-are cont Telegram legat');
  expect(salveaza().disabled).toBe(true);
  apasa('Renunță');
  apasa('Fără zi de naștere (3)');
  apasa('Zi de naștere Ana Rusu');
  expect(screen.getByRole('dialog').textContent).toContain('Botul felicită numai membrii');
  expect(screen.queryByRole('button', { name: 'Elimină data' })).toBeNull();
  scrieZiua('31', '4', '');
  expect(screen.getByRole('alert').textContent).toContain('nu există');
  expect(salveaza().disabled).toBe(true);
  scrieZiua('30', '4', '');
  fireEvent.click(salveaza());
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(zile).toEqual([{ p_token: 'tok', p_inscrieri: [], p_membru: 'm0', p_era: null, p_zi: 30, p_luna: 4, p_an: null }]);
  apasa('Toți (7)');
  expect(sectiune('Toți oamenii').getByText('30 aprilie · anul nu e știut · salvată în Membri')).toBeTruthy();
});

it('la cine a fost doar la evenimente pornește de la data scrisă la înscriere, iar corectura se poate șterge', async () => {
  const { zile, control } = randeaza();
  fireEvent.click(await screen.findByRole('button', { name: 'Zi de naștere Elena Vieru' }));
  expect(screen.getByRole('dialog').textContent).toContain('Se vede numai aici');
  apasa('Folosește 29 mar 1988');
  control.refuza = 'birthday_invalid';
  fireEvent.click(salveaza());
  await waitFor(() => expect(zile).toHaveLength(1));
  await waitFor(() => expect(salveaza().disabled).toBe(false));
  control.refuza = '';
  fireEvent.click(salveaza());
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(zile[1]).toMatchObject({ p_inscrieri: ['i3', 'i4'], p_membru: null, p_zi: 29, p_luna: 3, p_an: 1988 });
  expect(sectiune('Toți oamenii').getByText(/^29 martie · .*scrisă de un organizator/)).toBeTruthy();
  apasa('Zi de naștere Elena Vieru');
  expect(salveaza().disabled).toBe(true);
  apasa('Elimină data');
  await waitFor(() => expect(zile[2]).toMatchObject({ p_zi: null, p_luna: null, p_an: null }));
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
  const inscrieri = [inscriereOm('a', 'Ana Dima', { telefon: '069111222' }), inscriereOm('b', 'Dan Lupu', { telefon: '+373 69 333 444' })];
  randeaza({ inscrieri, zile_grup: [], cu_urari: [] });
  fireEvent.change(await screen.findByRole('searchbox', { name: 'Caută un om' }), { target: { value: '069333444' } });
  const toti = sectiune('Toți oamenii');
  expect(toti.getAllByRole('listitem')).toHaveLength(1);
  apasa('Legați (0)');
  expect(toti.getByText('Nimeni nu se potrivește.')).toBeTruthy();
  expect(sectiune('Zile de naștere').getByText('Nicio dată știută încă.')).toBeTruthy();
});

it.each(['admin_oameni', 'admin_sala_date'])('când %s nu se încarcă, se poate cere din nou', async (cazut) => {
  const raspunsuri = { admin_sala_date: salaBrowser(), admin_oameni: oameniBrowser() };
  server.use(...Object.entries(raspunsuri).map(([functie, corp]) => rpcHandler(functie, () => functie === cazut
    ? HttpResponse.json({}, { status: 500 }) : HttpResponse.json(corp))));
  render(<FurnizorSesiuneAdmin token="tok" onAuthError={() => false} showToast={vi.fn()}><EcranOameni /></FurnizorSesiuneAdmin>);
  await screen.findByRole('alert');
  server.use(rpcHandler(cazut, () => HttpResponse.json(raspunsuri[cazut as keyof typeof raspunsuri])));
  apasa('Reîncearcă');
  await screen.findByRole('heading', { name: 'Toți oamenii' });
});
