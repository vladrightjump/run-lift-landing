import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { antrenament, member, panou, session } from '../../../tests/support/builders/member';
import { server } from '../../../tests/support/vitest.setup';
import { rpcHandler } from '../../../tests/support/handlers';
import { SUPABASE } from '../../shared/lib/backend';
import { memberRequest } from '../../shared/lib/member';
import { ContPage } from './ContPage';

// jsdom n-are `matchMedia`; cu mișcarea redusă, cifrele apar direct.
beforeEach(() => { vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {}, removeEventListener() {} })); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); localStorage.removeItem('runlift-member'); window.history.replaceState(null, '', '/'); });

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
      if(p_action==='dashboard') return HttpResponse.json(panou({upcoming:approved ? [antrenament(2)] : []}));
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
  await screen.findAllByText('Run + Lift · Ediția 5');
  expect(screen.getByText(/6 km/)).toBeTruthy();
  await expect(memberRequest('alt-cont','read')).rejects.toThrow('session_changed');
  click('Editează profilul');
  type(screen.getByLabelText('Prenume'),'Ioana');
  click('Salvează profilul');
  await screen.findByRole('heading',{name:/^Ioana/});
  expect(screen.queryByRole('button',{name:/Salvează și solicită/})).toBeNull();
  click('Solicită acces în grup');
  click(/Salvează și solicită/);
  await screen.findByText('Cererea a fost trimisă organizatorilor.');
  expect(actions).toContain('apply');
  approved=true;
  fireEvent(document,new Event('visibilitychange'));
  await waitFor(()=>expect(screen.getAllByText('Activ')).toHaveLength(2));
  click('Deconectare');
  await screen.findByLabelText('Adresa de email');
  await waitFor(()=>expect(screen.queryByText(/6 km/)).toBeNull());
});

it('arată cele trei căi, respingerea și cererea online fără parametru în adresă', async ()=>{
  const actions:string[] = [];
  server.use(rpcHandler('member_portal',async ({request})=>{
    const {p_action} = await request.json() as {p_action:string};
    if(p_action==='dashboard') return HttpResponse.json(panou());
    actions.push(p_action);
    return HttpResponse.json({...member,first_name:'Ana',group_status:'declined',online:false,events_access:true,
      online_request:p_action==='request_online' ? 'pending' : 'none',event_visible:true,registration_open:false,
      events:[{edition:5,status:'registered',current:false}],schedule:[],history:[]});
  }), http.post(SUPABASE.url+'/auth/v1/verify',()=>HttpResponse.json(session)));
  localStorage.setItem('runlift-member', JSON.stringify(session));
  render(<ContPage />);
  await screen.findByText('Ediții anterioare');
  expect(screen.getAllByText(/Cererea ta nu a fost aprobată\. Poți trimite una nouă\./).length).toBeGreaterThan(0);
  expect(screen.queryByText('Înscrierile sunt închise.')).toBeNull();
  fireEvent.click(screen.getByRole('tab',{name:'Cont'}));
  fireEvent.click(screen.getByRole('button',{name:'Solicită acces online'}));
  await screen.findByText('Cererea pentru programul online a fost trimisă organizatorilor.');
  expect(screen.getByText(/verifică cererea ta pentru programul online/)).toBeTruthy();
  expect(actions).toContain('request_online');
});

it('o citire mai veche nu șterge cererea online abia trimisă și arată programul dat înainte de aprobare', async ()=>{
  let release: (() => void) | undefined;
  let state = {...member,first_name:'Ana',group_status:'pending',schedule_access:true,online:false,online_request:'none',
    schedule:[{session_date:'2026-12-20',starts_at:'09:00:00',location:'Parcul Valea Morilor'}],history:[],events:[]};
  server.use(rpcHandler('member_portal',async ({request})=>{
    const {p_action} = await request.json() as {p_action:string};
    if(p_action==='dashboard') return HttpResponse.json(panou({upcoming:[antrenament(2,{location:'Parcul Valea Morilor'})]}));
    if(p_action==='request_online') { state={...state,online_request:'pending'}; return HttpResponse.json(state); }
    const stale = state;
    if(release === null) await new Promise<void>(resolve => { release = resolve; });
    return HttpResponse.json(stale);
  }));
  localStorage.setItem('runlift-member', JSON.stringify(session));
  render(<ContPage />);
  await screen.findByText(/Parcul Valea Morilor/);
  expect(screen.getAllByText('În verificare').length).toBeGreaterThan(0);
  fireEvent.click(screen.getByRole('tab',{name:'Cont'}));
  release = null as unknown as undefined;
  fireEvent(document,new Event('visibilitychange'));
  await waitFor(()=>expect(release).toBeTypeOf('function'));
  fireEvent.click(screen.getByRole('button',{name:'Solicită acces online'}));
  await screen.findByText(/verifică cererea ta pentru programul online/);
  release!();
  await new Promise(resolve => setTimeout(resolve, 50));
  expect(screen.queryByRole('button',{name:'Solicită acces online'})).toBeNull();
});

/** Serverul de panou: starea se schimbă ca în baza de date, după acțiunea primită. */
function serverPanou(contul: object, start = panou()) {
  let stare = start;
  const cereri: [string, Record<string, unknown>][] = [];
  const control = { pica: false };
  server.use(rpcHandler('member_portal', async ({ request }) => {
    const { p_action, p_data } = await request.json() as { p_action: string; p_data: Record<string, unknown> };
    if (p_action === 'read') return HttpResponse.json({ ...member, first_name: 'Ana', ...contul });
    if (p_action !== 'dashboard') cereri.push([p_action, p_data]);
    if (control.pica) return HttpResponse.json({ message: 'training_unavailable' }, { status: 400 });
    if (p_action === 'dash_answer') stare = { ...stare, upcoming: stare.upcoming.map((z) =>
      z.date === p_data.date ? { ...z, mine: p_data.response as 'yes' } : z) };
    if (p_action === 'dash_goal') stare = { ...stare, goal: Number(p_data.goal) };
    if (p_action === 'dash_result_add') stare = { ...stare, results: [...stare.results, { id: String(stare.results.length), ...p_data } as never] };
    if (p_action === 'dash_result_delete') stare = { ...stare, results: stare.results.filter((r) => r.id !== p_data.id) };
    return HttpResponse.json({ ...stare, link: p_action === 'dash_link' ? { code: 'a'.repeat(32), bot_username: 'RunLiftBot' } : null });
  }));
  localStorage.setItem('runlift-member', JSON.stringify(session));
  render(<ContPage />);
  return { cereri, control };
}
const apasa = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const inGrup = { group_status: 'approved', schedule_access: true };

it('confirmă, renunță și arată eroarea fără să piardă răspunsul', async () => {
  const { cereri, control } = serverPanou(inGrup, panou({ linked: true, trainings: [{ date: '2026-07-21', came: true }],
    upcoming: [antrenament(2, { coming: ['Maria', 'Ion'] })] }));
  await screen.findByText('2 persoane vin');
  apasa('Vin');
  await screen.findByText('Te-ai înscris. Ne vedem acolo!');
  apasa('Nu mai pot veni');
  await screen.findByText('Ai răspuns că nu poți veni.');
  expect(cereri.map(([, d]) => d.response)).toEqual(['yes', 'no']);
  control.pica = true;
  apasa('Vin totuși');
  await screen.findByText(/Răspunsul nu a fost salvat/);
  expect(screen.getByText('Ai răspuns că nu poți veni.')).toBeTruthy();
});

it('un antrenament anulat lasă butonul pe următorul care are loc', async () => {
  const bun = antrenament(4);
  const { cereri } = serverPanou(inGrup, panou({ linked: true, upcoming: [antrenament(2, { status: 'cancelled' }), bun] }));
  await screen.findByText('Următorul care are loc');
  expect(screen.getAllByText('Anulat').length).toBeGreaterThan(0);
  apasa('Vin');
  await screen.findByText('Te-ai înscris. Ne vedem acolo!');
  expect(cereri).toEqual([['dash_answer', { date: bun.date, response: 'yes' }]]);
});

it('fără Telegram conectat dă linkul spre bot și nu arată cifre goale', async () => {
  serverPanou(inGrup, panou({ upcoming: [antrenament(2)] }));
  await screen.findByText('Conectează Telegram ca să confirmi');
  expect(screen.queryByRole('button', { name: 'Vin' })).toBeNull();
  expect(screen.queryByRole('img', { name: /luna asta/ })).toBeNull();
  apasa('Conectează Telegram ca să confirmi');
  expect((await screen.findByRole('link', { name: /Deschide Telegram/ })).getAttribute('href'))
    .toBe('https://t.me/RunLiftBot?start=cont_' + 'a'.repeat(32));
});

it('un sportiv nou vede invitația la primul antrenament', async () => {
  serverPanou({ group_status: 'none' });
  await screen.findByRole('heading', { name: 'Rezervă primul antrenament' });
  expect(screen.queryByRole('heading', { name: 'Progresul meu' })).toBeNull();
  apasa('Solicită acces în grup');
  expect(screen.getByRole('button', { name: 'Salvează și solicită acces în grup' })).toBeTruthy();
});

it('când panoul nu răspunde, restul contului rămâne folosibil', async () => {
  server.use(rpcHandler('member_portal', async ({ request }) => ((await request.json() as { p_action: string }).p_action === 'read'
    ? HttpResponse.json({ ...member, first_name: 'Ana', ...inGrup }) : HttpResponse.json({ message: 'action_invalid' }, { status: 400 }))));
  localStorage.setItem('runlift-member', JSON.stringify(session));
  render(<ContPage />);
  await screen.findByRole('heading', { name: /^Ana/ });
  await waitFor(() => expect(screen.getByRole('button', { name: 'Reîncarcă' })).toBeTruthy(), { timeout: 5000 });
  fireEvent.click(screen.getByRole('tab', { name: 'Cont' }));
  expect(screen.getByRole('button', { name: 'Salvează profilul' })).toBeTruthy();
});

it('salvează obiectivul și rezultatele', async () => {
  const { cereri } = serverPanou(inGrup, panou({ linked: true, trainings: [{ date: '2026-07-21', came: true }] }));
  await screen.findAllByText('Progresul meu');
  fireEvent.keyDown(screen.getByRole('tab', { name: 'Acum' }), { key: 'ArrowRight' });
  expect(screen.getByRole('tab', { name: 'Progres' }).getAttribute('aria-selected')).toBe('true');
  apasa('Crește obiectivul');
  await waitFor(() => expect(cereri).toEqual([['dash_goal', { goal: 9 }]]));
  apasa('Adaugă un rezultat');
  const timp = (value: string) => { fireEvent.change(screen.getByLabelText('Timp'), { target: { value } }); apasa('Salvează rezultatul'); };
  timp('repede');
  await screen.findByText('Scrie timpul ca 24:10 sau 1:05:09.');
  timp('24:10');
  await screen.findByText('Rezultat salvat.');
  expect(cereri[1]).toMatchObject(['dash_result_add', { kind: 'run_5k', seconds: 1450 }]);
  apasa('Șterge');
  apasa('Sigur ștergi?');
  await screen.findByText(/Trece un timp/);
});

it('linkul de Telegram e același în toate taburile și poate fi cerut din nou', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
  const { cereri } = serverPanou(inGrup, panou({ upcoming: [antrenament(2)] }));
  apasa(await screen.findByText('Conectează Telegram ca să confirmi').then((b) => b.textContent!));
  await screen.findByRole('link', { name: /Deschide Telegram/ });
  fireEvent.click(screen.getByRole('tab', { name: 'Cont' }));
  expect(screen.getByRole('link', { name: /Deschide Telegram/ })).toBeTruthy();
  apasa('Cere alt link');
  await waitFor(() => expect(cereri.map(([a]) => a)).toEqual(['dash_link', 'dash_link']));
  await screen.findByRole('link', { name: /Deschide Telegram/ });
  act(() => { vi.advanceTimersByTime(15 * 60_000); });
  await waitFor(() => expect(screen.queryByRole('link', { name: /Deschide Telegram/ })).toBeNull());
  expect(screen.getByRole('button', { name: 'Conectează Telegram' })).toBeTruthy();
});

it('cine nu mai e în grupul din Telegram nu poate confirma', async () => {
  serverPanou(inGrup, panou({ linked: true, left_group: true, trainings: [{ date: '2026-07-21', came: true }] }));
  await screen.findByText(/nu poți confirma de aici/);
  expect(screen.queryByRole('button', { name: 'Vin' })).toBeNull();
  expect(screen.getByText('În pauză')).toBeTruthy();
});
