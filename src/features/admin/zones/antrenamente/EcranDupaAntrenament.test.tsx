import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { HttpResponse } from 'msw';
import { expect, it, vi } from 'vitest';
import { antrenamentNotat, intrebari } from '../../../../../tests/support/builders/member';
import { rpcHandler } from '../../../../../tests/support/handlers';
import { server } from '../../../../../tests/support/vitest.setup';
import { FurnizorSesiuneAdmin } from '../../data/adminSession';
import type { AntrenamentNotat, Intrebari } from './dupaAntrenamentApi';
import { EcranDupaAntrenament } from './EcranDupaAntrenament';

function randeaza(start: AntrenamentNotat[] | null) {
  let date = start;
  const cereri: Record<string, string | null>[] = [];
  const control = { refuza: '' };
  const lista = () => date ? HttpResponse.json(date) : HttpResponse.json({ message: 'x' }, { status: 500 });
  server.use(rpcHandler('admin_training_feedback', lista), rpcHandler('admin_note_reply', async ({ request }) => {
    const cerere = await request.json() as Record<string, string | null>;
    cereri.push(cerere);
    if (control.refuza) return HttpResponse.json({ message: control.refuza }, { status: 400 });
    date = date!.map((a) => ({ ...a, notes: a.notes.map((n) => n.id !== cerere.p_id ? n
      : { ...n, reply: cerere.p_text || null, reply_by: 'Vlad', replied_at: '2026-10-06T10:00:00Z' }) }));
    return lista();
  }));
  render(<FurnizorSesiuneAdmin token="tok" onAuthError={() => false} showToast={vi.fn()}><EcranDupaAntrenament /></FurnizorSesiuneAdmin>);
  return { cereri, control };
}
const scrie = (value: string) => {
  fireEvent.change(screen.getByRole('textbox'), { target: { value } });
  fireEvent.click(screen.getByRole('button', { name: 'Salvează răspunsul' }));
};

it('arată cine cum a notat, de la cel mai greu, și trimite răspunsul la o notă', async () => {
  const { cereri } = randeaza([antrenamentNotat()]);
  await screen.findByText('O notă așteaptă răspuns.');
  expect(screen.getAllByRole('term').map((e) => e.textContent)).toEqual(['Greu (1)', 'Numai bine (1)']);
  expect(screen.getByText('2 răspunsuri, 12 cu „Vin” la sondaj')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Răspunde: Mă doare genunchiul la fandări' }));
  scrie('Joi facem fără fandări.');
  await screen.findByText('Toate notele au răspuns.');
  expect(screen.getByText('Joi facem fără fandări.')).toBeTruthy();
  expect(cereri).toEqual([{ p_token: 'tok', p_id: 'n1', p_seen: null, p_text: 'Joi facem fără fandări.' }]);
});

it('păstrează textul când alt organizator a răspuns între timp', async () => {
  const { control } = randeaza([antrenamentNotat()]);
  control.refuza = 'note_changed';
  fireEvent.click(await screen.findByRole('button', { name: /^Răspunde/ }));
  scrie('Text lung');
  await screen.findByText(/Alt organizator a răspuns/);
  expect(screen.getByRole<HTMLTextAreaElement>('textbox').value).toBe('Text lung');
});

it('spune când nu e niciun răspuns', async () => {
  randeaza([]);
  await screen.findByText('Niciun răspuns încă.');
});

it('spune când răspunsurile nu se pot încărca', async () => {
  randeaza(null);
  await screen.findByText('Răspunsurile nu au putut fi încărcate.');
});

function randeazaIntrebari(start: Intrebari | null) {
  let date = start;
  const cereri: [string, Record<string, unknown>][] = [];
  const control = { refuza: '' };
  const scrie = (nume: string, schimba: (c: Record<string, never>) => Partial<Intrebari>) => rpcHandler(nume, async ({ request }) => {
    const { p_token: _, ...cerere } = await request.json() as Record<string, never>;
    cereri.push([nume, cerere]);
    if (control.refuza) return HttpResponse.json({ message: control.refuza }, { status: 400 });
    date = { ...date!, ...schimba(cerere) };
    return HttpResponse.json(date);
  });
  server.use(
    rpcHandler('admin_training_asks', () => date ? HttpResponse.json(date) : HttpResponse.json({ message: 'x' }, { status: 500 })),
    scrie('admin_training_auto', (c) => ({ auto: c.p_on, everyone: c.p_members === null, picked: c.p_members ?? date!.picked })),
    scrie('admin_ask_training', (c) => ({ trainings: date!.trainings.map((a) => ({ ...a, asked: [...a.asked, ...c.p_members as string[]] })) })));
  randeaza([]);
  return { cereri, control };
}
const bifa = (nume: RegExp, unde: ReturnType<typeof within> | typeof screen = screen) => unde.getByRole<HTMLInputElement>('checkbox', { name: nume });

it('întrebarea automată merge la nimeni, la toți sau doar la cei bifați', async () => {
  const { cereri } = randeazaIntrebari(intrebari({ auto: false, everyone: true, picked: [], trainings: [] }));
  await screen.findByText(/poate ajunge la 3 din 4 membri/);
  expect(screen.queryByRole('button', { name: 'Salvează' })).toBeNull();
  fireEvent.click(screen.getByRole('radio', { name: /Doar pe cine aleg/ }));
  expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Bifează cel puțin un om' }).disabled).toBe(true);
  fireEvent.click(bifa(/Ion Rusu/));
  fireEvent.click(screen.getByRole('button', { name: 'Salvează' }));
  await waitFor(() => expect(cereri).toEqual([['admin_training_auto', { p_on: true, p_members: ['ion'] }]]));
  await waitFor(() => expect(screen.queryByRole('button', { name: /Salvează|Se salvează/ })).toBeNull());
  expect(bifa(/Ion Rusu/).checked).toBe(true);
  for (const [nume, p_on] of [[/Pe toți cei care au venit/, true], [/Nu întreba singur/, false]] as const) {
    fireEvent.click(screen.getByRole('radio', { name: nume }));
    fireEvent.click(screen.getByRole('button', { name: 'Salvează' }));
    await waitFor(() => expect(cereri.at(-1)).toEqual(['admin_training_auto', { p_on, p_members: null }]));
    await waitFor(() => expect(screen.queryByRole('button', { name: /Salvează|Se salvează/ })).toBeNull());
  }
});

it('de mână: se bifează doar cine poate fi întrebat și n-a fost întrebat încă', async () => {
  const { cereri, control } = randeazaIntrebari(intrebari({ auto: false }));
  const zi = within(await screen.findByRole('region', { name: 'marți, 6 oct' }));
  expect([/Ana Popescu întrebat deja/, /Dan Cojocaru nu-i ajunge/].map((n) => bifa(n, zi).disabled)).toEqual([true, true]);
  expect(zi.queryByText(/Maria/)).toBeNull();
  fireEvent.click(zi.getByRole('button', { name: 'Bifează-i pe toți' }));
  control.refuza = 'training_closed';
  fireEvent.click(zi.getByRole('button', { name: 'Întreabă' }));
  await zi.findByText(/nu se mai poate răspunde/);
  control.refuza = '';
  fireEvent.click(zi.getByRole('button', { name: 'Întreabă' }));
  await waitFor(() => expect(bifa(/Ion Rusu întrebat deja/, zi).disabled).toBe(true));
  expect(cereri.at(-1)).toEqual(['admin_ask_training', { p_session: 's1', p_members: ['ion'] }]);
});

it('spune când botul e oprit, când nu e niciun antrenament și când setările nu se încarcă', async () => {
  randeazaIntrebari(intrebari({ bot_on: false, trainings: [] }));
  await screen.findByText(/Botul e oprit/);
  expect(screen.getByText(/Niciun antrenament în ultimele două zile/)).toBeTruthy();
});

it('spune când setările întrebării nu se pot încărca', async () => {
  randeazaIntrebari(null);
  await screen.findByText('Setările întrebării nu au putut fi încărcate.');
});
