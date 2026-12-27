import { fireEvent, render, screen } from '@testing-library/react';
import { HttpResponse } from 'msw';
import { expect, it, vi } from 'vitest';
import { antrenamentNotat } from '../../../../../tests/support/builders/member';
import { rpcHandler } from '../../../../../tests/support/handlers';
import { server } from '../../../../../tests/support/vitest.setup';
import { FurnizorSesiuneAdmin } from '../../data/adminSession';
import type { AntrenamentNotat } from './dupaAntrenamentApi';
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

it('spune de unde vin răspunsurile când nu e niciunul', async () => {
  randeaza([]);
  await screen.findByText(/se pornește din „Setări bot”/);
});

it('spune când răspunsurile nu se pot încărca', async () => {
  randeaza(null);
  await screen.findByText('Răspunsurile nu au putut fi încărcate.');
});
