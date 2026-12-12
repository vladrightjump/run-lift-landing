import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { expect, it } from 'vitest';
import { member, session } from '../../../tests/support/builders/member';
import { server } from '../../../tests/support/vitest.setup';
import { rpcHandler } from '../../../tests/support/handlers';
import { SUPABASE } from '../../shared/lib/backend';
import { memberRequest } from '../../shared/lib/member';
import { ContPage } from './ContPage';

it('verifică emailul, păstrează datele private și permite cererea de grup doar după conectare', async ()=>{
  const actions:string[] = [];
  let valid = false;
  let approved = false;
  server.use(
    http.post(SUPABASE.url+'/auth/v1/verify',()=>valid ? HttpResponse.json(session)
      : HttpResponse.json({message:'expired'},{status:400})),
    http.post(SUPABASE.url+'/auth/v1/logout',()=>new HttpResponse(null,{status:204})),
    rpcHandler('member_portal',async ({request})=>{
      const {p_action,p_data} = await request.json() as {p_action:string;p_data:object};
      actions.push(p_action);
      return HttpResponse.json({...member,...p_data,online:true,
        group_status:approved ? 'approved' : p_action==='apply' ? 'pending' : 'none',
        event_visible:true,schedule_access:approved,events:[{edition:5,status:'registered'}],
        schedule:[{session_date:'2026-12-12',starts_at:'08:00:00',location:'Parc'}],
        history:[{title:'Alergare',note:'6 km',done:true,effort:'2',logged_at:'2026-12-05T11:30:00Z'}]});
    }),
  );
  render(<ContPage />);
  const click = (name:string|RegExp) => fireEvent.click(screen.getByRole('button',{name}));
  const type = (el:HTMLElement,value:string) => fireEvent.change(el,{target:{value}});
  type(await screen.findByLabelText('Adresa de email'),member.email);
  click('Trimite codul');
  await screen.findByLabelText('Cod din email');
  click('Schimbă emailul');
  click('Trimite codul');
  type(await screen.findByLabelText('Cod din email'),'111111');
  click('Confirmă codul');
  await screen.findByRole('alert');
  expect(actions).toEqual([]);
  click('Retrimite codul');
  await screen.findByText('Am trimis un cod nou.');
  valid=true;
  click('Confirmă codul');
  await screen.findByText('Run + Lift · Ediția 5');
  expect(screen.getByText(/6 km/)).toBeTruthy();
  await expect(memberRequest('alt-cont','read')).rejects.toThrow('session_changed');
  click('Editează profilul');
  type(screen.getByLabelText('Prenume'),'Ioana');
  click('Salvează profilul');
  await screen.findByText('Ioana!');
  expect(screen.queryByText(/Completează cererea/)).toBeNull();
  window.history.replaceState({},'', '/cont?grup=1');
  fireEvent(document,new Event('visibilitychange'));
  fireEvent.click(await screen.findByText(/Completează cererea/));
  window.history.replaceState({},'', '/cont');
  click(/Salvează și solicită/);
  await screen.findByText('Organizatorii verifică cererea ta.');
  expect(actions).toContain('apply');
  approved=true;
  fireEvent(document,new Event('visibilitychange'));
  await screen.findByText(/Parc/);
  click('Deconectare');
  await screen.findByLabelText('Adresa de email');
  await waitFor(()=>expect(screen.queryByText(/6 km/)).toBeNull());
});
