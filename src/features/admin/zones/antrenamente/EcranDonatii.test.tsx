import { fireEvent, render, screen, within } from '@testing-library/react';
import { HttpResponse } from 'msw';
import { expect, it, vi } from 'vitest';
import { rpcHandler } from '../../../../../tests/support/handlers';
import { server } from '../../../../../tests/support/vitest.setup';
import { FurnizorSesiuneAdmin } from '../../data/adminSession';
import type { Register } from '../../../../../bot/src/lib/donations';
import { EcranDonatii } from './EcranDonatii';

const data: Register = {
  month:'2027-01-01', today:'2026-12-12', firstSchedule:'2027-01-01', revision:1, message:'Salut!', newCount:0,
  members:[{ name:'Ana',id:'1212',dm:true,date:null,excluded:false,delivery:null,due:null }],
};
const setup = (register: Register) => {
  const changes: unknown[] = [];
  server.use(rpcHandler('admin_sala_donations',async ({ request }) => {
    const { p_change } = await request.json() as {p_change:{action?: string}};
    if (p_change.action) changes.push(p_change);
    return HttpResponse.json(register);
  }));
  render(<FurnizorSesiuneAdmin token="tok" onAuthError={() => false} showToast={vi.fn()}><EcranDonatii /></FurnizorSesiuneAdmin>);
  return changes;
};
const click = (name: string) => fireEvent.click(screen.getByRole('button',{name}));
it('pregătește luna fără să programeze mesaje', async () => {
  const changes = setup({...data,revision:0,newCount:1,members:[]});
  await screen.findByText('Pregătește luna');
  click('Pregătește lista');
  expect(changes).toEqual([]);
  click('Confirmă');
  await vi.waitFor(() => expect(changes).toEqual([{action:'sync',revision:0}]));
});
it('în decembrie, poate modifica textul și programa în ianuarie, fără trimitere imediată', async () => {
  const changes = setup(data);
  await screen.findByText('Ana · 1212');
  click('Editează');
  expect(screen.queryByRole('option',{name:'A donat'})).toBeNull();
  click('Înapoi');
  click('Editează textul');
  fireEvent.change(screen.getByRole('textbox'),{target:{value:'Mesaj privat'}});
  click('Confirmă');
  await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  click('Verifică destinatarii (1)');
  expect(screen.queryByText('Trimite în privat')).toBeNull();
  const dialog = within(screen.getByRole('dialog'));
  fireEvent.change(dialog.getByLabelText(/Data trimiterii/),{target:{value:'2027-01-21'}});
  click('Programează');
  await vi.waitFor(() => expect(changes).toEqual([
    {action:'message',revision:1,message:'Mesaj privat'},
    {action:'remind',revision:1,ids:['1212'],date:'2027-01-21'},
  ]));
});
