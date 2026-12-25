import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { it, expect, vi, afterEach } from 'vitest';
import { AdminLogin } from '../../src/features/admin/pages/AdminLogin';
import { ContPage } from '../../src/features/cont/ContPage';
import { googleRequest, saveGoogleMember } from '../../src/shared/lib/googleMember';
import { functionReply, rpcResponse } from '../support/responses';
import { server } from '../support/vitest.setup';

vi.mock('../../src/shared/lib/memberAccess', () => ({googleClientId:'test',googleMembers:true,profilesEnabled:true}));
let callback: (value: {credential:string}) => void;
const initialize = vi.fn((options: {callback: typeof callback}) => { callback = options.callback; });
const google = {accounts:{id:{initialize,renderButton:vi.fn()}}};
afterEach(() => { initialize.mockClear(); localStorage.clear(); vi.unstubAllGlobals(); });
async function credential() {
  const script = document.querySelector('script[src*="accounts.google.com"]');
  if (script && !initialize.mock.calls.length) {
    vi.stubGlobal('google',google);
    fireEvent.load(script);
  }
  await waitFor(() => expect(initialize).toHaveBeenCalled());
  initialize.mockClear();
  act(() => callback({credential:'test'}));
}

it('keeps password recovery available on script failure, retries and links after confirmation',async () => {
  const onLogin = vi.fn();
  render(<AdminLogin onLogin={onLogin}/>);
  const scripts = () => document.querySelectorAll('script[src*="accounts.google.com"]');
  fireEvent.error(scripts()[0]);
  fireEvent.click(await screen.findByText('Încearcă din nou'));
  vi.stubGlobal('google',google);
  fireEvent.load(scripts()[1]);
  server.use(functionReply('google-signin',{email:'organizer@gmail.com',ticket:'proof'}),
    rpcResponse('google_manage',{token:'session'}));
  await credential();
  expect(await screen.findByText('organizer@gmail.com')).toBeTruthy();
  expect(onLogin).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText('Utilizator'),{target:{value:'organizer'}});
  fireEvent.change(screen.getByPlaceholderText('••••••••'),{target:{value:'test'}});
  fireEvent.click(screen.getByText('Asociază și intră'));
  await waitFor(()=>expect(onLogin).toHaveBeenCalledWith('session'));
});

it('can cancel unlink and sign in with an already linked identity',async () => {
  const onLogin = vi.fn();
  render(<AdminLogin onLogin={onLogin}/>);
  fireEvent.click(screen.getByText('Elimină asocierea cu Google'));
  fireEvent.click(screen.getByText('Renunță'));
  server.use(functionReply('google-signin',{token:'linked'}));
  await credential();
  await waitFor(()=>expect(onLogin).toHaveBeenCalledWith('linked'));
});

it('rejects unverified mailboxes, supports logout and clears expired sessions',async () => {
  render(<ContPage/>);
  server.use(functionReply('google-signin',{error:'mailbox'},{status:403}));
  await credential();
  expect(await screen.findByRole('alert')).toBeTruthy();
  fireEvent.click(screen.getByText('Încearcă din nou'));
  server.use(functionReply('google-signin',{token:'session',user_id:'ana'}),
    rpcResponse('google_member',{user_id:'ana',first_name:'Ana',events:[],history:[],email:'demo@gmail.com'}));
  await credential();
  expect(await screen.findByRole('heading',{name:'Ana'})).toBeTruthy();
  await expect(googleRequest('another','read',{})).rejects.toThrow('session_changed');
  fireEvent.click(screen.getByRole('tab',{name:'Cont'}));
  fireEvent.click(screen.getByText('Deconectare'));
  await screen.findByText('Nu ai cont?');
  expect(screen.queryByText('Sesiunea a expirat. Intră din nou în cont.')).toBeNull();
  server.use(rpcResponse('google_member',{message:'invalid_token'},{status:400}));
  act(()=>saveGoogleMember({token:'expired',user_id:'ana'}));
  await waitFor(()=>expect(localStorage.getItem('runlift-google-member')).toBeNull());
  act(()=>window.dispatchEvent(new StorageEvent('storage')));
  await screen.findByText('Sesiunea a expirat. Intră din nou în cont.');
  act(()=>saveGoogleMember({token:'fresh',user_id:'ana'}));
  expect(sessionStorage.getItem('runlift-session-expired')).toBeNull();
});

it('uses a code for registration and recovery, then signs in with password alone',async()=>{
  render(<ContPage/>);
  const click=(name:string)=>fireEvent.click(screen.getByRole('button',{name}));
  const email=()=>fireEvent.change(screen.getByLabelText('Adresa de email'),{target:{value:'ana@example.com'}});
  const password=(name:string)=>fireEvent.change(screen.getByLabelText(name),{target:{value:'password-demo'}});
  const code=async()=>fireEvent.change(await screen.findByLabelText('Cod din email'),{target:{value:'123456'}});
  const sent=functionReply('member-login',{sent:true});
  const success=functionReply('member-login',{token:'member',user_id:'ana'});
  server.use(sent,rpcResponse('google_member',{user_id:'ana',first_name:'Ana',events:[],history:[],email:'ana@example.com'}));
  click('Creează un cont');
  email();
  click('Trimite codul');
  await code();
  password('Parolă nouă');
  click('Arată parola');
  server.use(functionReply('member-login',{error:'code'},{status:401}));
  click('Creează contul');
  expect((await screen.findByRole('alert')).textContent).toContain('Codul nu este valid');
  server.use(success);
  click('Creează contul');
  await screen.findByRole('heading',{name:'Ana'});
  fireEvent.click(screen.getByRole('tab',{name:'Cont'}));
  click('Deconectare');
  await screen.findByLabelText('Adresa de email');
  email();
  password('Parolă');
  click('Intră în cont');
  await screen.findByRole('heading',{name:'Ana'});
  fireEvent.click(screen.getByRole('tab',{name:'Cont'}));
  click('Deconectare');
  await screen.findByLabelText('Adresa de email');
  click('Ai uitat parola?');
  email();
  server.use(sent);
  click('Trimite codul');
  await code();
  click('Schimbă emailul');
  click('Înapoi la conectare');
  expect(screen.getByLabelText('Adresa de email')).toBeTruthy();
});

it('keeps password sign-in available when organizer Google access is restricted',async () => {
  const onLogin = vi.fn();
  render(<AdminLogin onLogin={onLogin}/>);
  server.use(functionReply('google-signin',{error:'restricted'}));
  await credential();
  expect((await screen.findByRole('alert')).textContent).toContain('Alege contul cu adresa invitată');
  expect(screen.getByRole('button',{name:'Intră în cont'})).toBeTruthy();
  expect(onLogin).not.toHaveBeenCalled();
});

it('explains when the Google address already belongs to another profile',async () => {
  render(<ContPage/>);
  server.use(functionReply('google-signin',{error:'email_taken'}));
  await credential();
  expect((await screen.findByRole('alert')).textContent).toContain('are deja un profil Run + Lift');
});

it('asks Google for the official theme that matches each page',async () => {
  const last = () => google.accounts.id.renderButton.mock.lastCall?.[1];
  const member = render(<ContPage/>);
  await waitFor(() => expect(initialize).toHaveBeenCalled());
  expect(last()).toMatchObject({theme:'outline_dark',size:'large',text:'continue_with',locale:'ro'});
  member.unmount();
  initialize.mockClear();
  render(<AdminLogin onLogin={vi.fn()}/>);
  await waitFor(() => expect(initialize).toHaveBeenCalled());
  expect(last()).toMatchObject({theme:'outline'});
});

it('sets a forgotten organizer password after a fresh Google confirmation',async () => {
  const onLogin = vi.fn();
  render(<AdminLogin onLogin={onLogin}/>);
  fireEvent.click(screen.getByText('Ai uitat parola?'));
  expect(screen.getByRole('heading',{name:'Parolă nouă'})).toBeTruthy();
  expect(screen.queryByLabelText('Parola nouă')).toBeNull();
  server.use(functionReply('google-signin',{token:'proaspat'}),rpcResponse('admin_set_password',{message:'invalid_token'},{status:400}));
  await credential();
  const scrie = async () => {
    fireEvent.change(await screen.findByLabelText('Parola nouă'),{target:{value:'parola-de-test'}});
    fireEvent.click(screen.getByText('Salvează parola și intră'));
  };
  await scrie();
  expect((await screen.findByRole('alert')).textContent).toContain('Confirmarea a expirat');
  expect(onLogin).not.toHaveBeenCalled();
  server.use(functionReply('google-signin',{token:'proaspat'}),rpcResponse('admin_set_password',{saved:true,username:'organizer'}));
  await credential();
  await scrie();
  await waitFor(()=>expect(onLogin).toHaveBeenCalledWith('proaspat'));
});
