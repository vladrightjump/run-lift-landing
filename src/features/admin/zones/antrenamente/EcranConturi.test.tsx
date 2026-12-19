import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { HttpResponse } from 'msw';
import { expect, it, vi } from 'vitest';
import { member } from '../../../../../tests/support/builders/member';
import { rpcHandler } from '../../../../../tests/support/handlers';
import { server } from '../../../../../tests/support/vitest.setup';
import { FurnizorSesiuneAdmin } from '../../data/adminSession';
import { EcranConturi } from './EcranConturi';

const show = () => {
  const showToast = vi.fn();
  render(<FurnizorSesiuneAdmin token="tok" onAuthError={() => false} showToast={showToast}>
    <EcranConturi />
  </FurnizorSesiuneAdmin>);
  return showToast;
};
const click = (name:string) => fireEvent.click(screen.getByRole('button',{name}));

it('caută, filtrează, cere confirmarea și reîncarcă accesul pentru contul selectat',async ()=>{
  let online = false;
  const writes:unknown[] = [];
  server.use(rpcHandler('admin_accounts',async ({request})=>{
    const args = await request.json() as {p_action:string};
    if(args.p_action) { writes.push(args); online = true; }
    return HttpResponse.json([{...member,online,completed:2,group_status:'pending',events:[{edition:7,status:'waiting'}]}]);
  }));
  const toast = show();
  await screen.findByText(member.email);
  fireEvent.change(screen.getByRole('searchbox'),{target:{value:'altcineva'}});
  expect(screen.getByText('Niciun cont găsit.')).toBeTruthy();
  fireEvent.change(screen.getByRole('searchbox'),{target:{value:'ANA'}});
  fireEvent.change(screen.getByRole('combobox'),{target:{value:'pending'}});
  expect(screen.getByText(/Ediția 7 · în așteptare/)).toBeTruthy();
  click('Respinge cererea');
  click('Renunță');
  expect(writes).toEqual([]);
  expect(screen.getByRole('button',{name:'Aprobă accesul în grup'})).toBeTruthy();
  click('Online și jurnal');
  click('Confirmă');
  await screen.findByText('Cerere în așteptare · Online activ');
  expect(writes).toEqual([{p_token:'tok',p_user:member.user_id,p_action:'enable'}]);
  await waitFor(()=>expect(toast).toHaveBeenCalledWith(expect.objectContaining({kind:'success'})));
});

it('nu raportează succes când schimbarea nu a fost confirmată',async ()=>{
  server.use(rpcHandler('admin_accounts',async ({request})=>{
    const args = await request.json() as {p_action:string};
    return args.p_action ? new HttpResponse(null,{status:409}) : HttpResponse.json([{...member,completed:0}]);
  }));
  const toast = show();
  await screen.findByText(member.email);
  click('Membru în grup');
  expect(screen.getByRole('dialog',{name:'Aprobă accesul în grup'})).toBeTruthy();
  click('Confirmă');
  await waitFor(()=>expect(toast).toHaveBeenCalledWith(expect.objectContaining({kind:'error'})));
});

it('cere parola titularului și nu acordă drepturi când parola este refuzată',async()=>{
  const writes:unknown[] = [];
  server.use(rpcHandler('admin_accounts',()=>HttpResponse.json([{...member,has_password:true,can_delegate:true}])),
    rpcHandler('admin_organizer',async({request})=>{
      const args=await request.json() as {p_action:string};
      if(args.p_action==='owners')return HttpResponse.json([{username:'principal',self:true,google:false}]);
      writes.push(args);
      return HttpResponse.json({error:'password'});
    }));
  const toast=show();
  await screen.findByText('principal (tu) · Parolă');
  click('Administrator');
  fireEvent.change(screen.getByLabelText('Parola ta de organizator'),{target:{value:'fixture-only'}});
  click('Confirmă');
  expect((await screen.findByRole('alert')).textContent).toContain('Verifică parola');
  expect(writes).toEqual([{p_action:'grant_admin',p_user:member.user_id,p_email:member.email,p_token:'tok',p_password:'fixture-only'}]);
  expect(toast).not.toHaveBeenCalled();
  click('Renunță');
});

it('ascunde administrarea rolurilor pentru un administrator delegat',async()=>{
  server.use(rpcHandler('admin_accounts',()=>HttpResponse.json([{...member,is_admin:true,can_delegate:false,has_password:true}])));
  show();
  await screen.findByText(member.email);
  expect(screen.queryByRole('button',{name:'Administrator'})).toBeNull();
  expect(screen.getByRole('button',{name:'Program în parc'})).toHaveProperty('ariaPressed','false');
});
