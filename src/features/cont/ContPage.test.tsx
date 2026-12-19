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
  expect(screen.queryByRole('button',{name:/Salvează și solicită/})).toBeNull();
  fireEvent.click(await screen.findByText(/Solicită acces în grup/));
  click(/Salvează și solicită/);
  await screen.findByText(/Organizatorii verifică cererea ta\./);
  expect(actions).toContain('apply');
  approved=true;
  fireEvent(document,new Event('visibilitychange'));
  await screen.findByText(/Parc/);
  click('Deconectare');
  await screen.findByLabelText('Adresa de email');
  await waitFor(()=>expect(screen.queryByText(/6 km/)).toBeNull());
});

it('arată cele trei căi, respingerea și cererea online fără parametru în adresă', async ()=>{
  const actions:string[] = [];
  server.use(rpcHandler('member_portal',async ({request})=>{
    const {p_action} = await request.json() as {p_action:string};
    actions.push(p_action);
    return HttpResponse.json({...member,first_name:'Ana',group_status:'declined',online:false,events_access:true,
      online_request:p_action==='request_online' ? 'pending' : 'none',event_visible:true,registration_open:false,
      events:[{edition:5,status:'registered',current:false}],schedule:[],history:[]});
  }), http.post(SUPABASE.url+'/auth/v1/verify',()=>HttpResponse.json(session)));
  localStorage.setItem('runlift-member', JSON.stringify(session));
  render(<ContPage />);
  await screen.findByText('Ediții anterioare');
  expect(screen.getByText('Cererea ta nu a fost aprobată. Poți trimite una nouă.')).toBeTruthy();
  expect(screen.queryByText('Înscrierile sunt închise.')).toBeNull();
  fireEvent.click(screen.getByRole('button',{name:'Solicită acces online'}));
  await screen.findByText('Cererea pentru programul online a fost trimisă organizatorilor.');
  expect(screen.getByText(/verifică cererea ta pentru programul online/)).toBeTruthy();
  expect(actions).toContain('request_online');
  localStorage.removeItem('runlift-member');
});

it('o citire mai veche nu șterge cererea online abia trimisă și arată programul dat înainte de aprobare', async ()=>{
  let release: (() => void) | undefined;
  let state = {...member,first_name:'Ana',group_status:'pending',schedule_access:true,online:false,online_request:'none',
    schedule:[{session_date:'2026-12-20',starts_at:'09:00:00',location:'Parcul Valea Morilor'}],history:[],events:[]};
  server.use(rpcHandler('member_portal',async ({request})=>{
    const {p_action} = await request.json() as {p_action:string};
    if(p_action==='request_online') { state={...state,online_request:'pending'}; return HttpResponse.json(state); }
    const stale = state;
    if(release === null) await new Promise<void>(resolve => { release = resolve; });
    return HttpResponse.json(stale);
  }));
  localStorage.setItem('runlift-member', JSON.stringify(session));
  render(<ContPage />);
  await screen.findByText(/Parcul Valea Morilor/);
  expect(screen.getByText('În verificare')).toBeTruthy();
  release = null as unknown as undefined;
  fireEvent(document,new Event('visibilitychange'));
  await waitFor(()=>expect(release).toBeTypeOf('function'));
  fireEvent.click(screen.getByRole('button',{name:'Solicită acces online'}));
  await screen.findByText(/verifică cererea ta pentru programul online/);
  release!();
  await new Promise(resolve => setTimeout(resolve, 50));
  expect(screen.queryByRole('button',{name:'Solicită acces online'})).toBeNull();
  localStorage.removeItem('runlift-member');
});
