import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { HttpResponse } from 'msw';
import { afterEach, expect, it, vi } from 'vitest';
import { InvalidTokenError } from '../../../../shared/lib/rpc';
import { antrenamenteRegulate } from '../../../../../tests/support/builders/member';
import { dateSala } from '../../../../../tests/support/builders/sala';
import { rpcHandler } from '../../../../../tests/support/handlers';
import { server } from '../../../../../tests/support/vitest.setup';
import { REGULI_IMPLICITE, type Reguli } from '../../../../shared/lib/reguliRealizari';
import { FurnizorSesiuneAdmin } from '../../data/adminSession';
import { EcranRealizari } from './EcranRealizari';

afterEach(() => { vi.restoreAllMocks(); });

function randeaza(settings: Reguli | null = null) {
  let salvate = { revision: 0, settings };
  const cereri: { p_revision: number; p_settings: Reguli }[] = [];
  const control = { refuza: '', citirea: 200, asteapta: Promise.resolve(), garda: null as (() => boolean) | null, onAuthError: vi.fn<(err: unknown) => boolean>(() => false) };
  server.use(
    rpcHandler('admin_sala_date', () => HttpResponse.json(dateSala({
      antrenamente: antrenamenteRegulate.map(({ date }) => ({ id: date, session_date: date, starts_at: '06:30', location: 'Parc', status: 'done', poll_sent: true })),
      raspunsuri: antrenamenteRegulate.filter((z) => z.came).map(({ date }) => ({ session_id: date, member_id: 'ana', response: 'yes', is_first_training: false, responded_at: `${date}T03:00:00Z` })),
    }))),
    rpcHandler('public_achievement_settings', () => HttpResponse.json(control.citirea === 200 ? salvate : {}, { status: control.citirea })),
    rpcHandler('admin_set_achievement_settings', async ({ request }) => {
      if (control.refuza) return HttpResponse.json({ message: control.refuza }, { status: 400 });
      const cerere = await request.json() as typeof cereri[number];
      cereri.push(cerere);
      await control.asteapta;
      salvate = { revision: salvate.revision + 1, settings: cerere.p_settings };
      return HttpResponse.json(salvate);
    }),
  );
  render(<FurnizorSesiuneAdmin token="tok" onAuthError={(err) => control.onAuthError(err)} showToast={vi.fn()}>
    <EcranRealizari inregistreazaGardaIesire={(garda) => { control.garda = garda; }} /></FurnizorSesiuneAdmin>);
  return { cereri, control };
}
const buton = (name: string | RegExp) => screen.getByRole<HTMLButtonElement>('button', { name });
const apasa = (name: string | RegExp) => fireEvent.click(buton(name));
const scrie = (camp: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(camp), { target: { value } });

it('schimbă numele și mesajul unei realizări, cu felicitarea la vedere, și le salvează', async () => {
  const { cereri } = randeaza();
  fireEvent.click(await screen.findByRole('button', { name: 'Schimbă: 25 de antrenamente' }));
  expect(screen.queryByRole('button', { name: 'Salvează regulile' })).toBeNull();
  scrie('La câte antrenamente', '30');
  scrie(/^Numele/, ' Treizeci! ');
  const exemplu = screen.getByRole('group', { name: 'Cum arată felicitarea' });
  expect(within(exemplu).getByText('Ai ajuns la 30 de antrenamente.')).toBeTruthy();
  scrie(/^Mesajul din felicitare/, 'Ești de-al casei.');
  expect(within(exemplu).getByText('Ești de-al casei.')).toBeTruthy();
  apasa('Salvează regulile');
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Salvează regulile' })).toBeNull());
  expect(cereri).toHaveLength(1);
  expect(cereri[0].p_revision).toBe(0);
  expect(cereri[0].p_settings.lista).toContainEqual({ fel: 'total', prag: 30, nume: 'Treizeci!', urare: 'Ești de-al casei.', activa: true });
  expect(await screen.findByText('Treizeci!')).toBeTruthy();
});

it('pornește și oprește din lista gata făcută, cu câți membri o au și ce dispare la salvare', async () => {
  const { cereri } = randeaza();
  const zece = await screen.findByRole('button', { name: 'Se dă: 10 antrenamente' });
  expect(zece.getAttribute('aria-pressed')).toBe('true');
  expect((await screen.findAllByText('O are un membru')).length).toBeGreaterThan(1);
  expect(buton('Se dă: 5 antrenamente').getAttribute('aria-pressed')).toBe('false');
  expect(within(buton('Schimbă: 5 antrenamente')).getByText('Oprită. Ar primi-o un membru')).toBeTruthy();
  apasa('Se dă: 5 antrenamente');
  fireEvent.click(zece);
  expect(screen.getByText('10 antrenamente: de la un membru')).toBeTruthy();
  apasa('Salvează regulile');
  await waitFor(() => expect(cereri).toHaveLength(1));
  const activa = (prag: number) => cereri[0].p_settings.lista.find((r) => r.fel === 'total' && r.prag === prag)!.activa;
  expect([activa(5), activa(10), activa(25)]).toEqual([true, false, true]);
});

it('adaugă una proprie și o poate scoate; cele gata făcute doar se opresc', async () => {
  randeaza();
  fireEvent.click(await screen.findByRole('button', { name: 'Schimbă: 25 de antrenamente' }));
  expect(screen.queryByRole('button', { name: 'Scoate realizarea' })).toBeNull();
  apasa('Adaugă un total pe an');
  scrie('La câte antrenamente într-un an', '60');
  expect(buton(/^Schimbă: 60 de antrenamente în/)).toBeTruthy();
  apasa('Scoate realizarea');
  expect(screen.queryByRole('button', { name: /^Schimbă: 60/ })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Salvează regulile' })).toBeNull();
});

it('nu lasă un prag dublu sau gol și cere confirmare la plecare', async () => {
  const { control } = randeaza();
  await screen.findByRole('button', { name: 'Schimbă: 4 săptămâni la rând' });
  expect(control.garda!()).toBe(true);
  apasa('Adaugă o serie');
  scrie('După câte săptămâni', '12');
  expect(screen.getByRole('alert').textContent).toContain('12 e deja în listă');
  scrie('După câte săptămâni', '');
  expect(screen.getByRole('alert').textContent).toContain('între 2 și 104');
  expect(buton('Salvează regulile').disabled).toBe(true);
  const intreaba = vi.spyOn(window, 'confirm').mockReturnValue(false);
  expect(control.garda!()).toBe(false);
  expect(intreaba).toHaveBeenCalledOnce();
});

it('ascunde realizările și revine la lista de la început', async () => {
  const { cereri } = randeaza();
  fireEvent.click(await screen.findByRole('button', { name: 'Arată realizările în conturile membrilor' }));
  expect(screen.getByText('toate realizările, cât timp sunt ascunse')).toBeTruthy();
  apasa('Salvează regulile');
  await waitFor(() => expect(cereri).toHaveLength(1));
  expect(cereri[0].p_settings).toMatchObject({ active: false, lista: REGULI_IMPLICITE.lista });
  await waitFor(() => expect(buton('Revino la lista de la început').disabled).toBe(false));
  apasa('Revino la lista de la început');
  apasa('Salvează regulile');
  await waitFor(() => expect(cereri).toHaveLength(2));
  expect(cereri[1]).toMatchObject({ p_revision: 1, p_settings: REGULI_IMPLICITE });
});

it('păstrează ce ai scris când alt organizator a salvat între timp', async () => {
  const { control } = randeaza();
  control.refuza = 'achievement_settings_conflict';
  fireEvent.click(await screen.findByRole('button', { name: 'Adaugă un total' }));
  scrie('La câte antrenamente', '350');
  apasa('Salvează regulile');
  expect((await screen.findByRole('alert')).textContent).toContain('Alt organizator a schimbat regulile');
  expect(buton('Schimbă: 350 de antrenamente')).toBeTruthy();
});

const cuMinimul = (prag: number, activa = true): Reguli => ({ active: true, lista: [{ fel: 'luna', prag, nume: '', urare: '', activa }] });

it('spune și ce ia un minim mai mare la luna întreagă, dar nu ce era deja ascuns', async () => {
  randeaza(cuMinimul(1));
  fireEvent.click(await screen.findByRole('button', { name: /^Schimbă: Toată luna/ }));
  await screen.findAllByText('O are un membru');
  scrie(/cel puțin atâtea antrenamente$/, '31');
  expect(screen.getByText('Toată luna: de la un membru')).toBeTruthy();
  cleanup();
  randeaza({ ...cuMinimul(1), active: false });
  await screen.findAllByText('O are un membru');
  apasa(/^Se dă: Toată luna/);
  expect(screen.getByText('Nesalvat')).toBeTruthy();
  expect(screen.queryByText(/dispar din conturi/)).toBeNull();
});

it('păstrează ce s-a schimbat cât timp se salva și nu mai are nevoie de încă o citire', async () => {
  const { cereri, control } = randeaza();
  let gata = () => {};
  control.asteapta = new Promise((ok) => { gata = ok; });
  fireEvent.click(await screen.findByRole('button', { name: 'Se dă: 5 antrenamente' }));
  control.citirea = 500;
  apasa('Salvează regulile');
  await waitFor(() => expect(cereri).toHaveLength(1));
  apasa('Se dă: 250 de antrenamente');
  gata();
  await waitFor(() => expect(buton('Salvează regulile').disabled).toBe(false));
  apasa('Salvează regulile');
  await waitFor(() => expect(cereri).toHaveLength(2));
  expect(cereri[1].p_revision).toBe(1);
  expect(cereri[1].p_settings.lista.filter((r) => r.activa && [5, 250].includes(r.prag))).toHaveLength(2);
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Salvează regulile' })).toBeNull());
  expect(buton('Se dă: 250 de antrenamente').getAttribute('aria-pressed')).toBe('true');
});

it('la o sesiune expirată cere autentificarea, iar fără reguli de la server spune asta', async () => {
  const { control } = randeaza();
  control.refuza = 'invalid_token';
  control.onAuthError.mockReturnValue(true);
  fireEvent.click(await screen.findByRole('button', { name: 'Se dă: 5 antrenamente' }));
  apasa('Salvează regulile');
  await waitFor(() => expect(control.onAuthError).toHaveBeenCalledWith(expect.any(InvalidTokenError)));
  cleanup();
  server.use(rpcHandler('public_achievement_settings', () => HttpResponse.json({ code: 'PGRST202' }, { status: 404 })));
  render(<FurnizorSesiuneAdmin token="tok" onAuthError={() => false} showToast={vi.fn()}><EcranRealizari inregistreazaGardaIesire={() => {}} /></FurnizorSesiuneAdmin>);
  expect((await screen.findByRole('alert', {}, { timeout: 5000 })).textContent).toContain('nu au putut fi încărcate');
});
