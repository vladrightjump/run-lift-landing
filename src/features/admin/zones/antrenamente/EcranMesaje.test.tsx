import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { HttpResponse } from 'msw';
import { expect, it, vi } from 'vitest';
import { mesajMembru, omCuMesaje } from '../../../../../tests/support/builders/member';
import { rpcHandler } from '../../../../../tests/support/handlers';
import { server } from '../../../../../tests/support/vitest.setup';
import { FurnizorSesiuneAdmin } from '../../data/adminSession';
import { EcranMesaje } from './EcranMesaje';
import type { OmCuMesaje } from './mesajeApi';

function randeaza(start: OmCuMesaje[] | null) {
  let date = start;
  const cereri: Record<string, unknown>[] = [];
  const control = { refuza: '', date: (nou: OmCuMesaje[]) => { date = nou; } };
  const scrie = (nume: string, schimba: (om: OmCuMesaje, c: Record<string, never>) => OmCuMesaje) => rpcHandler(nume, async ({ request }) => {
    const { p_token: _, ...cerere } = await request.json() as Record<string, never>;
    cereri.push(cerere);
    if (control.refuza) return HttpResponse.json({ message: control.refuza }, { status: 400 });
    date = date!.map((om) => schimba(om, cerere));
    return HttpResponse.json(date);
  });
  const vazute = (om: OmCuMesaje) => om.messages.map((m) => ({ ...m, seen: true }));
  server.use(
    rpcHandler('admin_messages', () => date ? HttpResponse.json(date) : HttpResponse.json({ message: 'x' }, { status: 500 })),
    scrie('admin_send_message', (om, c) => !(c.p_members as string[]).includes(om.id) ? om
      : { ...om, messages: [...vazute(om), mesajMembru('r' + om.id, c.p_text, { author: 'Vlad', created_at: '2026-10-07T07:00:00Z' })] }),
    scrie('admin_message_done', (om, c) => om.messages.some((m) => m.id === c.p_upto) ? { ...om, messages: vazute(om) } : om));
  render(<FurnizorSesiuneAdmin token="tok" onAuthError={() => false} showToast={vi.fn()}><EcranMesaje /></FurnizorSesiuneAdmin>);
  return { cereri, control };
}
const ana = omCuMesaje('ana', 'Ana Popescu', [mesajMembru('m1', 'Mă doare genunchiul', { date: '2026-10-06', effort: 3 })], { account: true });
const ion = omCuMesaje('ion', 'Ion Rusu', [
  mesajMembru('m2', 'Pot veni cu un prieten?', { created_at: '2026-10-08T07:00:00Z', telegram: false, seen: true }),
  mesajMembru('m3', 'Sigur', { created_at: '2026-10-08T08:00:00Z', author: 'Vlad', delivered: true, seen: true }),
]);
const maria = omCuMesaje('maria', 'Maria Ionescu', [], { telegram: false, account: true });
const dan = omCuMesaje('dan', 'Dan Cojocaru', [], { telegram: false });
const scrie = (text: string) => fireEvent.change(screen.getByRole('textbox'), { target: { value: text } });
const apasa = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));

it('cine așteaptă răspuns stă primul, iar fiecare mesaj spune pe unde a mers', async () => {
  randeaza([ana, ion, maria]);
  await screen.findByText('Un membru așteaptă răspuns.');
  expect(screen.getAllByRole('article').map((a) => a.getAttribute('aria-label'))).toEqual(['Ana Popescu', 'Ion Rusu']);
  expect(screen.getByText(/din Telegram · despre marți, 6 oct \(Greu\)$/)).toBeTruthy();
  expect(screen.getByText(/din cont$/)).toBeTruthy();
  expect(screen.getByText(/^Vlad · .* · ajuns pe Telegram · văzut în cont$/)).toBeTruthy();
});

it('răspunde la ce vede pe ecran, iar reîncercarea nu trimite de două ori', async () => {
  const { cereri, control } = randeaza([ana, ion]);
  fireEvent.click(await screen.findByRole('button', { name: 'Răspunde: Ana Popescu' }));
  expect(screen.getByText('Îl primește pe Telegram și în cont, cu numele tău.')).toBeTruthy();
  scrie(' Joi fără fandări ');
  control.refuza = 'message_unreachable';
  apasa('Trimite');
  await screen.findByText(/Nu a plecat la nimeni/);
  control.refuza = '';
  apasa('Trimite');
  await screen.findByText('Nimeni nu așteaptă răspuns.');
  expect(cereri[1]).toEqual({ p_members: ['ana'], p_text: 'Joi fără fandări', p_upto: 'm1', p_request: expect.any(String) });
  expect(cereri[0]).toEqual(cereri[1]);
  expect(within(screen.getByRole('article', { name: 'Ana Popescu' })).getByText(/pleacă pe Telegram$/)).toBeTruthy();
});

it('textul schimbat după o eroare pleacă drept alt mesaj', async () => {
  const { cereri, control } = randeaza([ana]);
  fireEvent.click(await screen.findByRole('button', { name: 'Răspunde: Ana Popescu' }));
  scrie('Vino la 7');
  control.refuza = 'timeout';
  apasa('Trimite');
  await screen.findByText(/Nu s-a salvat/);
  control.refuza = '';
  scrie('Vino la 6');
  apasa('Trimite');
  await screen.findByText('Nimeni nu așteaptă răspuns.');
  expect(cereri[1].p_request).not.toBe(cereri[0].p_request);
});

it('ce scrie membrul cât se scrie răspunsul rămâne de văzut', async () => {
  const { cereri, control } = randeaza([ana]);
  fireEvent.click(await screen.findByRole('button', { name: 'Răspunde: Ana Popescu' }));
  scrie('Marți e bine');
  control.date([{ ...ana, messages: [...ana.messages, mesajMembru('m9', 'Mă doare și spatele', { created_at: '2026-10-06T09:00:00Z' })] }]);
  control.refuza = 'message_unreachable'; // Un refuz reîncarcă lista.
  apasa('Trimite');
  await screen.findByText(/Ana Popescu a mai scris între timp/);
  control.refuza = '';
  apasa('Trimite');
  await waitFor(() => expect(screen.queryByRole('textbox')).toBeNull());
  expect(cereri[1]).toMatchObject({ p_upto: 'm1' });
});

it('un mesaj preluat de bot și neconfirmat nu pare pe drum la nesfârșit', async () => {
  randeaza([omCuMesaje('ion', 'Ion Rusu', [mesajMembru('m3', 'Sigur', { author: 'Vlad', unsure: true })])]);
  await screen.findByText(/nu știm dacă a ajuns pe Telegram/);
});

it('un „mulțumesc” se închide fără răspuns', async () => {
  const { cereri } = randeaza([ana]);
  fireEvent.click(await screen.findByRole('button', { name: 'Nu cere răspuns: Ana Popescu' }));
  await screen.findByText('Nimeni nu așteaptă răspuns.');
  expect(cereri).toEqual([{ p_upto: 'm1' }]);
  expect(screen.queryByRole('button', { name: /Nu cere răspuns/ })).toBeNull();
});

it('un mesaj nou merge la oamenii bifați, câte unul separat', async () => {
  const { cereri } = randeaza([ana, maria, dan]);
  fireEvent.click(await screen.findByRole('button', { name: 'Mesaj nou' }));
  expect(screen.getByText(/Poate ajunge la 2 din 3 oameni/)).toBeTruthy();
  expect(screen.getByRole<HTMLInputElement>('checkbox', { name: /Dan Cojocaru nu-i ajunge/ }).disabled).toBe(true);
  expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Bifează cel puțin un om' }).disabled).toBe(true);
  apasa('Bifează-i pe toți');
  scrie('Marți alergăm în parc');
  apasa('Trimite la 2 oameni');
  await waitFor(() => expect(screen.queryByRole('textbox')).toBeNull());
  expect(cereri).toEqual([{ p_members: ['ana', 'maria'], p_text: 'Marți alergăm în parc', p_upto: null, p_request: expect.any(String) }]);
  expect(screen.getByRole('article', { name: 'Maria Ionescu' })).toBeTruthy();
});

it('cu mesajele botului oprite, i se răspunde pe Telegram o săptămână; apoi ecranul spune de ce nu se mai poate', async () => {
  randeaza([{ ...ana, telegram: false, account: false, recent: true }, { ...ion, telegram: false }]);
  fireEvent.click(await screen.findByRole('button', { name: 'Răspunde: Ana Popescu' }));
  expect(screen.getByText('Îl primește pe Telegram, cu numele tău.')).toBeTruthy();
  expect(within(screen.getByRole('article', { name: 'Ion Rusu' })).getByText(/Nu mai are pe unde/)).toBeTruthy();
});

it('spune când nu e niciun mesaj', async () => {
  randeaza([maria]);
  await screen.findByText(/Niciun mesaj încă/);
});

it('spune când mesajele nu se pot încărca', async () => {
  randeaza(null);
  await screen.findByText('Mesajele nu au putut fi încărcate.');
});
