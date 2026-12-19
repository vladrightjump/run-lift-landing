import { fireEvent, render, screen } from '@testing-library/react';
import { HttpResponse } from 'msw';
import { expect, it } from 'vitest';
import { member,session } from '../../../../tests/support/builders/member';
import { server } from '../../../../tests/support/vitest.setup';
import { rpcHandler } from '../../../../tests/support/handlers';
import { AntrenamenteOnlinePage } from './AntrenamenteOnlinePage';

it('reîncearcă citirea, salvează jurnalul personal și retrage programul la revocare',async ()=>{
  const day = {status:'training',title:'Intervale',blocks:[{title:'Alergare',text:'400 m',videos:[]}]};
  const program = {version:1,title:'HYROX',source:'test',sourceStart:'',weeks:[{title:'',days:Array(7).fill(day)}]};
  localStorage.setItem('runlift-member',JSON.stringify(session));
  localStorage.setItem('runlift-online-program:log:2026-09-07:6', JSON.stringify({
    session:JSON.stringify(day),done:true,note:'Notă locală',effort:'4',
  }));
  let fail=true;
  let online=true;
  let log;
  server.use(rpcHandler('member_portal',async ({request})=>{
    if(fail) return new HttpResponse(null,{status:500});
    const {p_action,p_data} = await request.json() as {p_action:string;p_data:object};
    if(p_action==='log') { log=p_data; return HttpResponse.json({saved:true}); }
    return HttpResponse.json({...member,online,program:online?program:null,program_key:'hash'});
  }));
  render(<AntrenamenteOnlinePage />);
  await screen.findByRole('alert');
  fail=false;
  fireEvent.click(screen.getByText('Încearcă din nou'));
  const note = await screen.findByLabelText('Rezultat sau observații');
  expect(note).toHaveProperty('value','');
  fireEvent.change(note,{target:{value:'1:30'}});
  fireEvent.click(screen.getByLabelText('Am terminat antrenamentul'));
  fireEvent.click(screen.getByText('Salvează jurnalul'));
  await screen.findByText('Jurnal salvat în cont.');
  expect(log).toMatchObject({program_key:'hash',note:'1:30',done:true});
  expect(screen.getByText('1 din 7 antrenamente finalizate')).toBeTruthy();
  online=false;
  fireEvent(document,new Event('visibilitychange'));
  await screen.findByRole('button',{name:'Solicită acces online'});
  expect(screen.queryByText('Salvează jurnalul')).toBeNull();
});

it('fără acces online: cere accesul, arată eroarea, așteptarea și lipsa numelui',async ()=>{
  localStorage.setItem('runlift-member',JSON.stringify(session));
  let state = {...member,first_name:'Ana',online:false,online_request:'none'};
  let fail = true;
  const actions:string[] = [];
  server.use(rpcHandler('member_portal',async ({request})=>{
    const {p_action} = await request.json() as {p_action:string};
    actions.push(p_action);
    if(p_action==='request_online') {
      if(fail) return new HttpResponse(null,{status:500});
      state = {...state,online_request:'pending'};
    }
    return HttpResponse.json(state);
  }));
  const view = render(<AntrenamenteOnlinePage />);
  fireEvent.click(await screen.findByRole('button',{name:'Solicită acces online'}));
  expect((await screen.findByRole('alert')).textContent).toContain('nu a fost confirmată');
  expect(screen.getByRole('button',{name:'Solicită acces online'})).toHaveProperty('disabled',false);
  fail = false;
  fireEvent.click(screen.getByRole('button',{name:'Solicită acces online'}));
  await screen.findByText(/este în verificare/);
  expect(screen.queryByRole('button',{name:'Solicită acces online'})).toBeNull();
  expect(actions.filter(a=>a==='request_online')).toHaveLength(2);
  view.unmount();
  state = {...member,first_name:'',online:false,online_request:'none'};
  render(<AntrenamenteOnlinePage />);
  expect((await screen.findByRole('link',{name:/Completează-ți numele/})).getAttribute('href')).toBe('/cont');
  expect(screen.queryByRole('button',{name:'Solicită acces online'})).toBeNull();
  localStorage.removeItem('runlift-member');
});
