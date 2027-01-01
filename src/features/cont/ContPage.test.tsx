import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { delay, http, HttpResponse } from 'msw';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { antrenament, member, mesaj, obiectiv, panou, session } from '../../../tests/support/builders/member';
import { server } from '../../../tests/support/vitest.setup';
import { rpcHandler } from '../../../tests/support/handlers';
import { SUPABASE } from '../../shared/lib/backend';
import { aziLaChisinau } from '../../shared/lib/formatare';
import { memberRequest } from '../../shared/lib/member';
import { mutaZile } from '../../shared/lib/zile';
import { ContPage } from './ContPage';

// jsdom n-are `matchMedia`; cu mișcarea redusă, cifrele apar direct.
beforeEach(() => { vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {}, removeEventListener() {} })); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); localStorage.clear(); sessionStorage.clear(); window.history.replaceState(null, '', '/'); });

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
  const control = { pica: false, stare: (noua: typeof stare) => { stare = noua; } };
  server.use(rpcHandler('member_portal', async ({ request }) => {
    const { p_action, p_data } = await request.json() as { p_action: string; p_data: Record<string, unknown> };
    if (p_action === 'read') return HttpResponse.json({ ...member, first_name: 'Ana', ...contul });
    if (p_action !== 'dashboard') cereri.push([p_action, p_data]);
    if (control.pica && p_action !== 'dashboard') return HttpResponse.json({ message: 'training_unavailable' }, { status: 400 });
    if (p_action === 'profile') return HttpResponse.json({ ...member, ...contul, ...p_data });
    if (p_action === 'dash_answer') stare = { ...stare, upcoming: stare.upcoming.map((z) =>
      z.date === p_data.date ? { ...z, mine: p_data.response as 'yes' } : z) };
    if (p_action === 'dash_goal') stare = { ...stare, goal: Number(p_data.goal) };
    if (p_action === 'dash_goals') {
      const { op, id, text } = p_data as { op: string; id: string; text: string };
      stare = { ...stare, goals: op === 'add' ? [...stare.goals, obiectiv('nou', text)] : op === 'delete' ? stare.goals.filter((o) => o.id !== id)
        : stare.goals.map((o) => o.id !== id ? o : op === 'edit' ? { ...o, text } : { ...o, achieved_at: op === 'achieve' ? '2026-12-01T10:00:00Z' : null }) };
    }
    if (p_action === 'dash_training') {
      stare = { ...stare, feedback: { open: { ...stare.feedback!.open!, effort: p_data.effort as number } } };
    }
    if (p_action === 'dash_write') stare = { ...stare, conversation: [...stare.conversation!, mesaj('nou', String(p_data.text))] };
    if (p_action === 'dash_seen') stare = { ...stare, conversation: stare.conversation!.map((m) => ({ ...m, new: false })) };
    if (p_action === 'dash_result_add') stare = { ...stare, results: [...stare.results, { id: String(stare.results.length), ...p_data } as never] };
    if (p_action === 'dash_result_delete') stare = { ...stare, results: stare.results.filter((r) => r.id !== p_data.id) };
    return HttpResponse.json({ ...stare, link: p_action === 'dash_link' ? { code: 'a'.repeat(32), bot_username: 'RunLiftBot' } : null });
  }));
  // Expirarea urmează ceasul testului, care poate fi fixat în altă zi decât cea reală.
  localStorage.setItem('runlift-member', JSON.stringify({ ...session, expires_at: Math.floor(Date.now() / 1000) + 3600 }));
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
  const link = await screen.findByRole('link', { name: 'Conectează Telegram ca să confirmi' });
  expect(screen.queryByRole('button', { name: 'Vin' })).toBeNull();
  expect(screen.queryByRole('img', { name: /luna asta/ })).toBeNull();
  expect(link.getAttribute('href'))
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

/** Lista din tabul Progres apare abia după ce sosesc regulile: fără ea, „nu e nicio felicitare” ar trece prea devreme. */
const realizarileAuAjuns = () => screen.findByRole('list', { name: 'Obținute', hidden: true });

it('felicită o singură dată pentru realizările noi și duce la ele', async () => {
  const azi = aziLaChisinau();
  const nou = { linked: true, trainings: [{ date: mutaZile(azi, -1), came: true }] };
  serverPanou(inGrup, panou(nou));
  const card = within(await screen.findByRole('region', { name: 'Felicitări' }));
  expect(card.getByText('Felicitări, Ana!')).toBeTruthy();
  expect(card.getByText('Ai venit la primul tău antrenament.')).toBeTruthy();
  fireEvent.click(card.getByRole('button', { name: 'Vezi realizările' }));
  expect(screen.getByRole('tab', { name: 'Progres' }).getAttribute('aria-selected')).toBe('true');
  await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Realizări' })));
  expect(screen.queryByRole('region', { name: 'Felicitări' })).toBeNull();
  cleanup();
  serverPanou(inGrup, panou(nou));
  await realizarileAuAjuns();
  expect(screen.queryByRole('region', { name: 'Felicitări' })).toBeNull();
});

it('felicitarea închisă lasă focusul pe tab, iar realizările vechi nu au una', async () => {
  const azi = aziLaChisinau();
  serverPanou(inGrup, panou({ linked: true, trainings: [{ date: mutaZile(azi, -1), came: true }] }));
  fireEvent.click(await screen.findByRole('button', { name: 'Închide notificarea' }));
  await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('tab', { name: 'Acum' })));
  cleanup();
  localStorage.clear();
  serverPanou(inGrup, panou({ linked: true, trainings: [{ date: mutaZile(azi, -40), came: true }] }));
  await realizarileAuAjuns();
  expect(screen.queryByRole('region', { name: 'Felicitări' })).toBeNull();
});

it('arată realizările, cu ziua lor, și ce urmează', async () => {
  serverPanou(inGrup, panou({ linked: true, trainings: [{ date: '2026-07-21', came: true }, { date: '2026-07-23', came: false }] }));
  await screen.findAllByText('Progresul meu');
  fireEvent.click(screen.getByRole('tab', { name: 'Progres' }));
  expect(within(await screen.findByRole('list', { name: 'Obținute' })).getByText('Primul antrenament').textContent).toMatch(/21 iul/);
  expect(within(screen.getByRole('list', { name: 'Urmează' })).getByText('10 antrenamente').textContent).toMatch(/1 din 10/);
});

it('urmează regulile din admin: textele lor, și nimic cât timp realizările sunt ascunse', async () => {
  const date = panou({ linked: true, trainings: [{ date: mutaZile(aziLaChisinau(), -1), came: true }] });
  const reguli = { active: true, lista: [{ fel: 'total', prag: 1, nume: 'Bun venit', urare: 'Prima tură e gata!', activa: true }] };
  const cuReguli = (settings: object) => rpcHandler('public_achievement_settings', () => HttpResponse.json({ revision: 1, settings }));
  server.use(cuReguli(reguli));
  serverPanou(inGrup, date);
  expect(await screen.findByText('Prima tură e gata!')).toBeTruthy();
  fireEvent.click(screen.getByRole('tab', { name: 'Progres' }));
  expect(screen.getByText('Bun venit')).toBeTruthy();
  cleanup();
  const citite = vi.fn();
  server.use(rpcHandler('public_achievement_settings', () => { citite(); return HttpResponse.json({ revision: 2, settings: { ...reguli, active: false } }); }));
  serverPanou(inGrup, date);
  await screen.findAllByText('Progresul meu');
  await waitFor(() => expect(citite).toHaveBeenCalled());
  await act(() => delay(50));
  expect(screen.queryByRole('region', { name: 'Felicitări' })).toBeNull();
  expect(screen.queryByRole('heading', { name: 'Realizări', hidden: true })).toBeNull();
});

it('fără reguli de la server, panoul merge și nu arată nicio realizare', async () => {
  const cerute = vi.fn();
  server.use(rpcHandler('public_achievement_settings', () => { cerute(); return HttpResponse.json({ code: 'PGRST202' }, { status: 404 }); }));
  serverPanou(inGrup, panou({ linked: true, trainings: [{ date: mutaZile(aziLaChisinau(), -1), came: true }] }));
  await screen.findAllByText('Progresul meu');
  await waitFor(() => expect(cerute).toHaveBeenCalled());
  await act(() => delay(50));
  fireEvent.click(screen.getByRole('tab', { name: 'Progres' }));
  expect(screen.getByRole('button', { name: 'Crește obiectivul' })).toBeTruthy();
  expect(screen.queryByRole('heading', { name: 'Realizări' })).toBeNull();
  expect(screen.queryByRole('region', { name: 'Felicitări' })).toBeNull();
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

it('obiectivele se adaugă, se schimbă, se ating și se șterg din „Acum”', async () => {
  const { cereri, control } = serverPanou({}, panou({ goals: [obiectiv('v', 'Vechi')] }));
  const scrie = (camp: string, v: string) => { fireEvent.change(screen.getByLabelText(camp), { target: { value: v } }); apasa('Salvează'); };
  fireEvent.click(await screen.findByRole('button', { name: 'Adaugă un obiectiv' }));
  control.pica = true;
  scrie('La ce lucrezi acum?', '10 tracțiuni');
  await screen.findByText(/Lista nu a fost salvată/);
  control.pica = false;
  apasa('Salvează');
  await screen.findByText('Obiectiv salvat.');
  expect(cereri.at(-1)).toEqual(['dash_goals', { op: 'add', text: '10 tracțiuni' }]);
  apasa('Schimbă: Vechi');
  scrie('Schimbă obiectivul', 'Primii 5 km');
  fireEvent.click(await screen.findByRole('button', { name: 'L-am atins: Primii 5 km' }));
  await screen.findByText('Obiective atinse (1)');
  fireEvent.click(screen.getByText('Obiective atinse (1)'));
  apasa('Încă lucrez la el: Primii 5 km');
  fireEvent.click(await screen.findByRole('button', { name: 'Schimbă: Primii 5 km' }));
  apasa('Șterge');
  await screen.findByText('Obiectiv șters.');
  expect(cereri.filter(([a]) => a === 'dash_goals').map(([, d]) => d.op)).toEqual(['add', 'add', 'edit', 'achieve', 'reopen', 'delete']);
});

it('răspunsul organizatorilor stă sub obiectiv, cu numele lui și textul la care se referă', async () => {
  serverPanou({}, panou({ goals: [obiectiv('a', 'HYROX la dublu', { reply: 'Începe cu perechile de marți.', reply_by: 'Vlad', reply_to: 'HYROX', replied_at: new Date().toISOString() })] }));
  await screen.findByText('Începe cu perechile de marți.');
  expect(screen.getByText('Nou')).toBeTruthy();
  expect(screen.getByText(/^Vlad · .*pentru „HYROX”$/)).toBeTruthy();
});

it('lista plină nu mai primește obiective, dar se poate schimba', async () => {
  serverPanou({}, panou({ goals: [obiectiv('a', 'a'.repeat(400))] }));
  await screen.findByText(/Lista e plină/);
  expect(screen.queryByRole('button', { name: 'Adaugă un obiectiv' })).toBeNull();
  apasa(/^Schimbă: /);
  expect(screen.getByLabelText<HTMLInputElement>('Schimbă obiectivul').maxLength).toBe(400);
});

const deschis = (id: string, date: string) => ({ feedback: { open: { session: id, date, effort: null } }, conversation: [] });

it('după antrenament: notează, iar nota pentru antrenor intră în Mesaje', async () => {
  const { cereri, control } = serverPanou(inGrup, panou(deschis('s', '2026-10-06')));
  await screen.findByText('Cum a fost antrenamentul de marți, 6 oct?');
  apasa('Greu');
  await screen.findByText('Notat: Greu.');
  expect(screen.getByRole('button', { name: 'Greu' }).getAttribute('aria-pressed')).toBe('true');
  apasa('Scrie-i antrenorului');
  fireEvent.change(screen.getByRole('textbox'), { target: { value: ' Mă doare genunchiul ' } });
  control.pica = true;
  apasa('Trimite');
  await screen.findByText(/Mesajul nu a plecat/);
  control.pica = false;
  apasa('Trimite');
  await screen.findByText(/Răspunsul îl găsești la Mesaje/);
  expect(screen.getByRole('list', { name: 'Conversația cu organizatorii' }).textContent).toContain('Mă doare genunchiul');
  const [prima, adoua] = cereri.filter(([actiune]) => actiune === 'dash_write').map(([, date]) => date);
  expect(prima).toEqual({ text: 'Mă doare genunchiul', session: 's', request: expect.any(String) });
  expect(adoua).toEqual(prima);
});

it('nota scrisă rămâne la antrenamentul ei când se deschide următorul', async () => {
  const { cereri, control } = serverPanou(inGrup, panou(deschis('a', '2026-10-06')));
  fireEvent.click(await screen.findByRole('button', { name: 'Scrie-i antrenorului' }));
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Despre marți' } });
  control.stare(panou(deschis('b', '2026-10-08')));
  fireEvent(window, new Event('visibilitychange'));
  await screen.findByText('Cum a fost antrenamentul de joi, 8 oct?');
  expect(screen.getByText('Despre antrenamentul de marți, 6 oct.')).toBeTruthy();
  control.pica = true;
  apasa('Trimite');
  await screen.findByText(/Încearcă din nou/);
  expect(cereri.at(-1)).toMatchObject(['dash_write', { session: 'a', text: 'Despre marți' }]);
  apasa('Renunță');
  expect(screen.queryByRole('alert')).toBeNull();
});

it('fără întrebare deschisă și fără legătură cu grupul, cele două secțiuni lipsesc', async () => {
  serverPanou(inGrup, panou({ feedback: { open: null }, conversation: null }));
  await screen.findByRole('button', { name: 'Dă feedback' });
  expect(screen.queryByText('După antrenament')).toBeNull();
  expect(screen.queryByText('Mesaje')).toBeNull();
});

it('mesajele: cel nou se vede în tab până ajunge pe ecran, iar omul poate scrie primul', async () => {
  let vede = () => {};
  let urmarit: Element | undefined;
  vi.stubGlobal('IntersectionObserver', class {
    constructor(spune: (intrari: { isIntersecting: boolean }[]) => void) { vede = () => spune([{ isIntersecting: true }]); }
    observe(el: Element) { urmarit = el; } disconnect() {}
  });
  const { cereri } = serverPanou(inGrup, panou({ linked: true, conversation: [
    ...['unu', 'doi', 'trei', 'patru'].map((text) => mesaj(text, text)), mesaj('m', 'Joi ne vedem la 07:00', { author: 'Vlad', new: true })] }));
  await screen.findByRole('tab', { name: 'Acum (1)' });
  expect(screen.getByText('Mesaje mai vechi (1)')).toBeTruthy();
  expect(cereri).toEqual([]);
  // Nu unul dintre cele strânse deasupra, care nu ajunge niciodată pe ecran.
  expect(urmarit?.textContent).toContain('Joi ne vedem la 07:00');
  vede();
  await screen.findByRole('tab', { name: 'Acum' });
  expect(cereri).toEqual([['dash_seen', { upto: 'm' }]]);
  // Rămâne însemnat cât omul e pe pagină.
  expect(screen.getByText('Nou ·', { exact: false }).textContent).toBe('Nou · ');
  apasa('Scrie organizatorilor');
  fireEvent.change(screen.getByRole('textbox', { name: /Mesaj pentru organizatori/ }), { target: { value: 'Vin și eu' } });
  apasa('Trimite');
  await screen.findByText('Am trimis mesajul.');
  expect(cereri.at(-1)).toEqual(['dash_write', { text: 'Vin și eu', request: expect.any(String) }]);
});

it('feedbackul cere o stare și o temă, iar reîncercarea păstrează același id', async () => {
  const { cereri, control } = serverPanou(inGrup);
  fireEvent.click(await screen.findByRole('button', { name: 'Dă feedback' }));
  apasa('Trimite');
  await screen.findByText('Alege cum te simți și cel puțin o temă.');
  fireEvent.click(screen.getByLabelText('Bine'));
  fireEvent.click(screen.getByLabelText('Forță'));
  control.pica = true;
  apasa('Trimite');
  await screen.findByText(/Feedbackul nu a fost trimis/);
  control.pica = false;
  apasa('Trimite');
  await screen.findByText(/îl citesc fără numele tău/);
  const trimise = cereri.filter(([a]) => a === 'dash_feedback');
  expect(trimise).toHaveLength(2);
  expect(trimise[1]).toEqual(trimise[0]);
  expect(trimise[1]).toMatchObject(['dash_feedback', { feeling: 2, topics: ['strength'], comment: '' }]);
});

it('fără grup nu apare feedbackul', async () => {
  serverPanou({ group_status: 'none' });
  await screen.findByRole('heading', { name: 'Obiectivele mele' });
  expect(screen.queryByRole('heading', { name: 'Feedback' })).toBeNull();
});

it('linkul de Telegram e același în toate taburile, după reîncărcare, și poate fi cerut din nou', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
  const { cereri } = serverPanou(inGrup, panou({ upcoming: [antrenament(2)] }));
  const linkuri = () => cereri.filter(([a]) => a === 'dash_link').length;
  const link = await screen.findByRole('link', { name: /Conectează Telegram/ });
  expect(screen.queryByRole('button', { name: /Cere alt link/ })).toBeNull();
  link.addEventListener('click', (e) => e.preventDefault());
  fireEvent.click(link);
  await screen.findAllByText(/Aștept confirmarea din Telegram/);
  fireEvent.click(screen.getByRole('tab', { name: 'Cont' }));
  expect(screen.getByRole('link', { name: 'Conectează Telegram' })).toBeTruthy();
  cleanup();
  render(<ContPage />);
  await screen.findAllByText(/Aștept confirmarea din Telegram/);
  expect(linkuri()).toBe(1);
  apasa('Cere alt link');
  await waitFor(() => expect(linkuri()).toBe(2));
  await screen.findAllByText(/Se deschide Telegram/);
  act(() => { vi.advanceTimersByTime(11 * 60_000); });
  await waitFor(() => expect(linkuri()).toBe(3));
  await screen.findByRole('link', { name: /Conectează Telegram/ });
});

it('după deschiderea botului, legătura apare fără reîncărcare', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
  let legat = false;
  let cod = 'b'.repeat(32);
  serverPanou(inGrup, panou({ upcoming: [antrenament(2)] }));
  server.use(rpcHandler('member_portal', async ({ request }) => {
    const { p_action } = await request.json() as { p_action: string };
    if (p_action === 'read') return HttpResponse.json({ ...member, ...inGrup });
    return HttpResponse.json(panou({ linked: legat, upcoming: [antrenament(2)],
      ...(p_action === 'dash_link' && { link: { code: cod, bot_username: 'RunLiftBot' } }) }));
  }));
  const link = await screen.findByRole('link', { name: /Conectează Telegram/ });
  link.addEventListener('click', (e) => e.preventDefault());
  fireEvent.click(link);
  legat = true;
  await screen.findAllByText(/Aștept confirmarea/);
  act(() => { vi.advanceTimersByTime(6_000); });
  await screen.findByRole('button', { name: 'Vin' });
  legat = false;
  expect(sessionStorage.getItem('runlift-link-telegram')).toContain('b'.repeat(32));
  fireEvent.click(screen.getByRole('tab', { name: 'Cont' }));
  cod = 'c'.repeat(32);
  apasa('Deconectează Telegram');
  apasa('Sigur deconectezi?');
  await waitFor(() => expect(screen.getByRole('link', { name: 'Conectează Telegram' }).getAttribute('href')).toContain(cod));
});

it('dacă linkul nu se poate pregăti, butonul rămâne și spune ce s-a întâmplat', async () => {
  const { control } = serverPanou(inGrup, panou({ upcoming: [antrenament(2)] }));
  control.pica = true;
  const buton = await screen.findByRole('button', { name: /Conectează Telegram/ });
  await waitFor(() => expect((buton as HTMLButtonElement).disabled).toBe(false));
  expect(screen.queryByRole('alert')).toBeNull();
  fireEvent.click(buton);
  await screen.findByText(/Linkul nu a putut fi creat/);
  control.pica = false;
  fireEvent.click(buton);
  await screen.findByRole('link', { name: /Conectează Telegram/ });
});

it('cine nu mai e în grupul din Telegram nu poate confirma', async () => {
  serverPanou(inGrup, panou({ linked: true, left_group: true, trainings: [{ date: '2026-07-21', came: true }] }));
  await screen.findByText(/nu poți confirma de aici/);
  expect(screen.queryByRole('button', { name: 'Vin' })).toBeNull();
  expect(screen.getByText('În pauză')).toBeTruthy();
});

const inZiua = (zi: string) => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(zi + 'T10:00:00Z')); };
/** `cate` antrenamente la care a venit, în zile la rând din septembrie 2026. */
const veniri = (cate: number) => Array.from({ length: cate }, (_, i) => ({ date: mutaZile('2026-09-01', i), came: true }));
const contLegat = (cate: number) => serverPanou(inGrup, panou({ linked: true, trainings: veniri(cate) }));
const carduri = () => screen.queryAllByRole('region', { name: 'Iulie–decembrie 2026', hidden: true });
const fila = (el: HTMLElement) => el.closest('[role=tabpanel]')!.getAttribute('aria-labelledby');

it('rezumatul cu cel puțin 10 antrenamente stă primul în Acum, cu cifrele și imaginea', async () => {
  inZiua('2027-01-10');
  contLegat(12);
  const card = await screen.findByRole('region', { name: 'Iulie–decembrie 2026' });
  expect(carduri()).toHaveLength(1);
  expect(fila(card)).toBe(screen.getByRole('tab', { name: 'Acum' }).id);
  expect(card.parentElement!.firstElementChild).toBe(card);
  expect(within(card).getByText('Îl vezi doar tu.')).toBeTruthy();
  await waitFor(() => expect(within(card).getAllByRole('listitem')).toHaveLength(4));
  expect(within(card).getAllByRole('listitem').map((li) => li.textContent).slice(0, 2))
    .toEqual(['12antrenamente', 'septembrieluna cea mai plină, cu 12 antrenamente']);
  const buton = within(card).getByRole('button', { name: 'Fă o imagine' });
  buton.focus();
  fireEvent.click(buton);
  fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Închide' }));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(document.activeElement).toBe(buton);
});

it('sub 10 antrenamente spune doar câte au fost, fără cifre și fără imagine', async () => {
  inZiua('2027-01-10');
  contLegat(4);
  const card = await screen.findByRole('region', { name: 'Iulie–decembrie 2026' });
  expect(card.textContent).toBe('Iulie–decembrie 2026Ai venit la 4 antrenamente.');
  expect(within(card).queryByRole('button')).toBeNull();
});

it('un singur antrenament se spune la singular', async () => {
  inZiua('2027-01-10');
  contLegat(1);
  expect(await screen.findByText('Ai venit la un antrenament.')).toBeTruthy();
});

it('fără Telegram conectat nu există rezumat', async () => {
  inZiua('2027-01-10');
  serverPanou(inGrup, panou({ trainings: veniri(12) }));
  await screen.findAllByText('Progresul meu');
  expect(carduri()).toHaveLength(0);
});

it('din februarie rezumatul stă în Progres, nu în Acum', async () => {
  inZiua('2027-02-01');
  contLegat(12);
  await screen.findAllByText('Progresul meu');
  expect(carduri()).toHaveLength(1);
  expect(fila(carduri()[0])).toBe(screen.getByRole('tab', { name: 'Progres' }).id);
});
