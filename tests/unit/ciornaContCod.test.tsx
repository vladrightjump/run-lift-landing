import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RegistrationForm } from '../../src/features/inscriere/components/RegistrationForm';
import { useRegistration } from '../../src/features/inscriere/hooks/useRegistration';
import { SNAPSHOT_CONFIG } from '../../src/shared/content/eventConfig';
import { EventConfigProvider } from '../../src/shared/lib/useEventConfig';
import { rpcHandler } from '../support/handlers';
import { server } from '../support/vitest.setup';

/** Datele contului urmează contul și în fluxul vechi, cu cod pe email (steagurile din teste). */
const inainte = new Date(SNAPSHOT_CONFIG.start + SNAPSHOT_CONFIG.tz).getTime() - 3 * 3_600_000;
const Formular = () => {
  const stats = { count:0, participants:[], waitlist:0 };
  const reg = useRegistration({ stats, now:inainte, showToast:() => {} });
  return <EventConfigProvider override={SNAPSHOT_CONFIG}><RegistrationForm reg={reg} stats={stats} /></EventConfigProvider>;
};

const CONTURI = { ana:['Ana', 'Veche'], bogdan:['Bogdan', 'Nou'] } as const;
type Om = keyof typeof CONTURI;
/** Sesiunea așa cum o ține clientul de autentificare, cu un token care spune cine e. */
function conecteaza(om: Om | null) {
  if (om) localStorage.setItem('runlift-member', JSON.stringify({ access_token:om, refresh_token:om,
    expires_at:Math.floor(Date.now() / 1000) + 3600, token_type:'bearer', user:{ id:om, email:`${om}@example.com` } }));
  else localStorage.removeItem('runlift-member');
  window.dispatchEvent(new StorageEvent('storage', { key:'runlift-member' }));
}
const identitate = () => ['prenume', 'nume', 'email'].map((n) => document.querySelector<HTMLInputElement>(`input[name="${n}"]`)!.value);

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({ matches:true, addEventListener() {}, removeEventListener() {} }));
  server.use(rpcHandler('member_portal', ({ request }) => {
    const om = request.headers.get('Authorization')!.replace('Bearer ', '') as Om;
    const [first_name, last_name] = CONTURI[om];
    return HttpResponse.json({ user_id:om, first_name, last_name, email:`${om}@example.com`, goal:'', events:[] });
  }));
});
afterEach(() => { cleanup(); localStorage.clear(); vi.unstubAllGlobals(); });

describe('datele din cont, cu cod pe email', () => {
  it('alt cont le înlocuiește, iar deconectarea le scoate', async () => {
    conecteaza('ana');
    render(<Formular />);
    await waitFor(() => expect(identitate()).toEqual(['Ana', 'Veche', 'ana@example.com']));
    act(() => conecteaza('bogdan'));
    await waitFor(() => expect(identitate()).toEqual(['Bogdan', 'Nou', 'bogdan@example.com']));
    act(() => conecteaza(null));
    await waitFor(() => expect(identitate()).toEqual(['', '', '']));
    expect(screen.getByText('Te-am deconectat, scrie din nou datele.')).toBeTruthy();
    expect(document.querySelector('input[name="account"][value="create"]')).toHaveProperty('checked', true);
  });
});
