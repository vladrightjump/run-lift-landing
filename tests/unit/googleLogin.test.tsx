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
  fireEvent.change(screen.getByPlaceholderText('vlad'),{target:{value:'organizer'}});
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
  expect(await screen.findByText('Ana!')).toBeTruthy();
  await expect(googleRequest('another','read',{})).rejects.toThrow('session_changed');
  fireEvent.click(screen.getByText('Deconectare'));
  await screen.findByText(/Continuă cu Gmail/);
  server.use(rpcResponse('google_member',{message:'invalid_token'},{status:400}));
  act(()=>saveGoogleMember({token:'expired',user_id:'ana'}));
  await waitFor(()=>expect(localStorage.getItem('runlift-google-member')).toBeNull());
  act(()=>window.dispatchEvent(new StorageEvent('storage')));
  await screen.findByText(/Continuă cu Gmail/);
});
