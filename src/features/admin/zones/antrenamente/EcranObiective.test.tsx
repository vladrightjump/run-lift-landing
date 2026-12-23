import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { HttpResponse } from 'msw';
import { expect, it, vi } from 'vitest';
import { obiectiv, omCuObiective } from '../../../../../tests/support/builders/member';
import { rpcHandler } from '../../../../../tests/support/handlers';
import { server } from '../../../../../tests/support/vitest.setup';
import { FurnizorSesiuneAdmin } from '../../data/adminSession';
import { EcranObiective } from './EcranObiective';

const raspuns = { reply: 'Bravo', reply_by: 'Vlad', reply_to: 'HYROX', replied_at: '2026-12-20T10:00:00Z' };

function randeaza(start = [obiectiv('a', '5 km'), obiectiv('b', 'HYROX', raspuns), obiectiv('c', 'Maraton', { achieved_at: '2026-12-01T10:00:00Z' })]) {
  let goals = start;
  const cereri: Record<string, string>[] = [];
  const control = { refuza: '' };
  const lista = () => HttpResponse.json(goals.length ? [omCuObiective(goals, { came: 1, username: 'ana' })] : []);
  server.use(rpcHandler('admin_goals', lista), rpcHandler('admin_goal_reply', async ({ request }) => {
    const cerere = await request.json() as Record<string, string>;
    cereri.push(cerere);
    if (control.refuza) return HttpResponse.json({ message: control.refuza }, { status: 400 });
    goals = goals.map((o) => o.id === cerere.p_id ? { ...o, ...raspuns, reply: cerere.p_text || null, reply_to: cerere.p_text ? o.text : null } : o);
    return lista();
  }));
  render(<FurnizorSesiuneAdmin token="tok" onAuthError={() => false} showToast={vi.fn()}><EcranObiective /></FurnizorSesiuneAdmin>);
  return { cereri, control };
}
const apasa = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const scrie = (value: string) => { fireEvent.change(screen.getByRole('textbox'), { target: { value } }); apasa('Salvează răspunsul'); };

it('începe cu ce așteaptă răspuns, iar obiectivul rămâne pe ecran după răspuns', async () => {
  const { cereri } = randeaza();
  fireEvent.click(await screen.findByRole('button', { name: 'Răspunde: 5 km' }));
  expect(screen.queryByText('HYROX')).toBeNull();
  expect(screen.getByText('1 antrenament cu „Vin” în ultimele 30 de zile')).toBeTruthy();
  scrie(' Începe cu 3 km. ');
  await screen.findByText('Începe cu 3 km.');
  expect(cereri).toEqual([{ p_token: 'tok', p_id: 'a', p_goal: '5 km', p_text: 'Începe cu 3 km.' }]);
  expect(screen.getByRole('button', { name: 'De răspuns (0)' })).toBeTruthy();
  apasa('Atinse');
  expect(screen.getByText('Maraton')).toBeTruthy();
  expect(screen.queryByText('5 km')).toBeNull();
});

it('un obiectiv schimbat după răspuns cere altul, iar cel vechi rămâne vizibil', async () => {
  randeaza([obiectiv('b', 'HYROX dublu', raspuns)]);
  fireEvent.click(await screen.findByRole('button', { name: 'Răspunde: HYROX dublu' }));
  expect(screen.getByRole<HTMLTextAreaElement>('textbox').value).toBe('');
  apasa('Renunță');
  expect(screen.getByText(/pentru „HYROX”/)).toBeTruthy();
});

it('păstrează textul scris când membrul a schimbat obiectivul între timp', async () => {
  const { control } = randeaza();
  control.refuza = 'goal_changed';
  fireEvent.click(await screen.findByRole('button', { name: 'Răspunde: 5 km' }));
  scrie('Text lung');
  await screen.findByText(/a schimbat sau a șters obiectivul/);
  expect(screen.getByRole<HTMLTextAreaElement>('textbox').value).toBe('Text lung');
});

it('răspunsul se poate șterge, iar lista goală spune de unde vin obiectivele', async () => {
  const { cereri } = randeaza([obiectiv('b', 'HYROX', raspuns)]);
  await screen.findByText('Toate obiectivele au răspuns.');
  apasa('Toate');
  apasa('Schimbă răspunsul: HYROX');
  apasa('Șterge răspunsul');
  await waitFor(() => expect(cereri[0].p_text).toBe(''));
  await screen.findByRole('button', { name: 'Răspunde: HYROX' });
});

it('spune când obiectivele nu se pot încărca', async () => {
  server.use(rpcHandler('admin_goals', () => HttpResponse.json({ message: 'x' }, { status: 500 })));
  render(<FurnizorSesiuneAdmin token="tok" onAuthError={() => false} showToast={vi.fn()}><EcranObiective /></FurnizorSesiuneAdmin>);
  await screen.findByText('Obiectivele nu au putut fi încărcate.');
});
