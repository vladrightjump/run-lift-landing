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
  click('Online');
  expect(screen.getByRole('dialog',{name:'Activează programul online'}).textContent).toContain('primește un email');
  click('Confirmă');
  await screen.findByText('Evenimente · Cerere grup · Online');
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
  click('Grup');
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
      if(args.p_action==='invites')return HttpResponse.json([]);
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
  expect(screen.getByRole('button',{name:'Grup'})).toHaveProperty('ariaPressed','false');
  expect(screen.getByRole('button',{name:'Evenimente'})).toHaveProperty('ariaPressed','true');
});

it('aduce cererea online primele și o poate respinge sau aproba din banner',async()=>{
  const writes:string[] = [];
  server.use(rpcHandler('admin_accounts',async ({request})=>{
    const args = await request.json() as {p_action?:string};
    if(args.p_action) writes.push(args.p_action);
    return HttpResponse.json([
      {...member,user_id:'b',email:'altul@example.com',completed:0},
      {...member,completed:0,online_request:writes.includes('decline_online') ? 'declined' : 'pending'},
    ]);
  }));
  show();
  await screen.findByText('Cere programul online.');
  expect(screen.getAllByRole('article')[0].textContent).toContain(member.email);
  fireEvent.change(screen.getByRole('combobox'),{target:{value:'pending'}});
  expect(screen.getAllByRole('article')).toHaveLength(1);
  click('Respinge cererea online');
  click('Confirmă');
  await waitFor(()=>expect(writes).toEqual(['decline_online']));
  await screen.findByText('Niciun cont găsit.');
});

it('oprește evenimentele pentru un cont, cu confirmare roșie',async()=>{
  server.use(rpcHandler('admin_accounts',()=>HttpResponse.json([{...member,completed:0,events_access:true}])));
  show();
  await screen.findByText(member.email);
  click('Evenimente');
  const dialog = screen.getByRole('dialog',{name:'Oprește evenimentele'});
  expect(dialog.querySelector('button[type=submit]')?.className).toMatch(/danger/);
});

it('recunoaște și administrează un cont deschis din Telegram, fără email',async()=>{
  let access = true;
  const writes:string[] = [];
  const row = {...member,email:null,first_name:'',last_name:'',telegram_name:'Ana Pop',telegram_username:'anapop',can_delegate:true,has_password:false};
  server.use(rpcHandler('admin_accounts',async({request})=>{
    const {p_action} = await request.json() as {p_action:string};
    if (p_action) { writes.push(p_action); access = p_action==='approve'; }
    return HttpResponse.json([{...row,telegram_access:access,schedule_access:access,group_status:access?'approved':'none'}]);
  }),rpcHandler('admin_organizer',()=>HttpResponse.json([])));
  show();
  await screen.findByRole('heading',{name:'Ana Pop'});
  expect(screen.getByText('Fără email · @anapop')).toBeTruthy();
  expect(screen.getByText('Evenimente · În grup prin Telegram · Fără online')).toBeTruthy();
  expect(screen.getByRole('group',{name:'Drepturi pentru Ana Pop'})).toBeTruthy();
  expect(screen.getByRole('option',{name:'Cereri (0)'})).toBeTruthy();
  expect(screen.queryByRole('button',{name:'Administrator'})).toBeNull();
  for (const value of ['@anapop','ana pop']) {
    fireEvent.change(screen.getByRole('searchbox'),{target:{value}});
    expect(screen.getByRole('heading',{name:'Ana Pop'})).toBeTruthy();
  }
  click('Grup');
  const dialog = screen.getByRole('dialog',{name:'Retrage accesul în grup'});
  expect(dialog.textContent).toContain('rămâne oprit chiar dacă persoana e în grupul Telegram');
  expect(dialog.textContent).toContain('primește un mesaj în Telegram');
  expect(document.body.textContent).not.toMatch(/null|undefined/);
  click('Confirmă');
  await screen.findByText('Evenimente · Fără grup · Fără online');
  click('Grup');
  click('Confirmă');
  await screen.findByText('Evenimente · În grup prin Telegram · Fără online');
  expect(writes).toEqual(['revoke','approve']);
});

it('invită un administrator cu adresa Gmail, arată linkul și poate anula',async()=>{
  let invites:{email:string;expires_at:string}[] = [];
  const writes:unknown[] = [];
  server.use(rpcHandler('admin_accounts',()=>HttpResponse.json([{...member,can_delegate:true}])),
    rpcHandler('admin_organizer',async({request})=>{
      const {p_action,p_email,p_password} = await request.json() as Record<'p_action'|'p_email'|'p_password',string>;
      if(p_action==='owners')return HttpResponse.json([{username:'principal',self:true,google:false}]);
      if(p_action==='invites')return HttpResponse.json(invites);
      writes.push([p_action,p_email]);
      if(p_password!=='fixture-only')return HttpResponse.json({error:'password'});
      invites = p_action==='invite_admin' ? [{email:p_email,expires_at:'2027-01-08T10:00:00Z'}] : [];
      return HttpResponse.json({saved:true});
    }));
  const toast=show();
  fireEvent.click(await screen.findByRole('button',{name:'Invită un administrator'}));
  const parola = (value:string)=>fireEvent.change(screen.getByLabelText('Parola ta de organizator'),{target:{value}});
  fireEvent.change(screen.getByLabelText('Adresa Gmail a persoanei'),{target:{value:'Nou@Gmail.com'}});
  parola('altceva');
  click('Invită');
  expect((await screen.findByRole('alert')).textContent).toContain('Verifică parola');
  parola('fixture-only');
  click('Invită');
  const invite = await screen.findByText('nou@gmail.com');
  expect(invite.parentElement?.textContent).toContain('valabilă până pe 8 ianuarie. Persoana deschide '+window.location.origin+'/admin');
  expect(screen.queryByRole('dialog')).toBeNull();
  click('Anulează invitația');
  parola('fixture-only');
  fireEvent.submit(screen.getByRole('dialog').querySelector('form')!);
  await waitFor(()=>expect(screen.queryByText('nou@gmail.com')).toBeNull());
  expect(writes).toEqual([['invite_admin','nou@gmail.com'],['invite_admin','nou@gmail.com'],['cancel_invite','nou@gmail.com']]);
  expect(toast).toHaveBeenLastCalledWith(expect.objectContaining({kind:'success',msg:'Invitație anulată.'}));
});

it('nu arată invitațiile unui administrator numit',async()=>{
  server.use(rpcHandler('admin_accounts',()=>HttpResponse.json([{...member,is_admin:true,can_delegate:false}])));
  show();
  await screen.findByText(member.email);
  expect(screen.queryByRole('button',{name:'Invită un administrator'})).toBeNull();
});
