import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { HttpResponse } from 'msw';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { dateCeas } from '../../../tests/support/builders/ceas';
import { member, panou } from '../../../tests/support/builders/member';
import { functionHandler, rpcHandler } from '../../../tests/support/handlers';
import { server } from '../../../tests/support/vitest.setup';
import type { Portal } from '../../shared/lib/member';
import { PanouMembru } from './components/PanouMembru';

vi.mock('../../shared/lib/memberAccess', async (original) => ({ ...await original<object>(), googleMembers: true }));

const AZI = '2026-10-07';
const plin = dateCeas(AZI);
type DateCeas = ReturnType<typeof dateCeas>;
const nelegat: DateCeas = { access: true, link: null, days: [], workouts: [] };
type Cerere = { action: string; session: string; [cheie: string]: unknown };
/** Ce are serverul acum; funcția Edge simulată îl schimbă, ca în realitate. */
let date: DateCeas;
let cereri: Cerere[];
const functia = (raspuns: (cerere: Cerere) => [object, number?]) => server.use(functionHandler('watch-coros', async ({ request }) => {
  const cerere = await request.json() as Cerere;
  cereri.push(cerere);
  const [corp, status] = raspuns(cerere);
  return HttpResponse.json(corp, { status });
}));
const deschide = (initial: DateCeas, adresa = '/cont#sanatate') => {
  date = initial;
  window.history.replaceState(null, '', adresa);
  return render(<PanouMembru member={{ ...member, program: null, program_key: null } as Portal} update={() => {}} join={false} logout={() => {}} />);
};
const apasa = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const taburi = () => screen.getAllByRole('tab').map((t) => t.textContent);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: Date.parse(AZI + 'T09:00:00Z') });
  vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
  localStorage.setItem('runlift-google-member', JSON.stringify({ token: 'sesiune', user_id: member.user_id }));
  cereri = [];
  server.use(
    rpcHandler('google_member', () => HttpResponse.json(panou({ user_id: member.user_id, linked: true }))),
    rpcHandler('member_watch', () => HttpResponse.json(date)),
  );
  functia(() => [{ left: 0 }]);
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); localStorage.clear(); window.history.replaceState(null, '', '/'); });

it('fără acces, contul rămâne cu taburile de dinainte, chiar și pe legătura spre Sănătate', async () => {
  const intrebat = vi.fn(() => HttpResponse.json(date));
  server.use(rpcHandler('member_watch', intrebat));
  deschide({ ...nelegat, access: false });
  await waitFor(() => expect(intrebat).toHaveBeenCalled());
  await act(async () => { await new Promise((gata) => setTimeout(gata, 50)); });
  expect(taburi()).toEqual(['Acum', 'Progres', 'Grup', 'Cont']);
  expect(screen.getByRole('tab', { selected: true }).textContent).toBe('Acum');
});

it('conectarea cere acordul separat și nu pleacă pe altă adresă decât a mărcii', async () => {
  deschide(nelegat);
  await screen.findByRole('heading', { name: 'Ce ceas porți?' });
  expect(taburi()).toEqual(['Acum', 'Progres', 'Sănătate', 'Grup', 'Cont']);
  expect(screen.getByRole<HTMLButtonElement>('button', { name: /^Garmin/ }).disabled).toBe(true);
  functia(() => [{ url: 'https://coros.com.alt-site.test/' }]);
  apasa(/^COROS/);
  expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Conectează COROS' }).disabled).toBe(true);
  fireEvent.click(screen.getByRole('checkbox', { name: /^Sunt de acord ca datele mele de sănătate/ }));
  apasa('Conectează COROS');
  expect((await screen.findByRole('alert')).textContent).toContain('Conectarea nu a reușit');
  expect(cereri).toEqual([{ action: 'start', session: 'sesiune', consent: '2026-12-25' }]);
});

it('la întoarcerea de la COROS leagă ceasul o dată, scoate codul din adresă și aduce zilele pe bucăți', async () => {
  let left = 90;
  functia(({ action }) => {
    if (action === 'sync') left = Math.max(0, left - 45);
    date = { ...plin, days: plin.days.slice(left), link: { ...plin.link!, left } };
    return [action === 'sync' ? { left } : { linked: true }];
  });
  deschide(nelegat, '/cont?code=cod&state=stare&utm_source=x');
  await screen.findByRole('heading', { name: 'Tu față de tine' });
  await waitFor(() => expect(cereri.map((c) => c.action)).toEqual(['finish', 'sync', 'sync']));
  expect(cereri[0]).toMatchObject({ code: 'cod', state: 'stare' });
  expect(window.location.search + window.location.hash).toBe('?utm_source=x#sanatate');
  await waitFor(() => expect(screen.queryByText(/^Aducem zilele/)).toBeNull());
});

it('un acord refuzat la COROS nu leagă nimic și o spune', async () => {
  deschide(nelegat, '/cont?error=access_denied&state=stare');
  expect((await screen.findByRole('alert')).textContent).toContain('Nu ai dat acordul');
  expect([cereri.length, window.location.search]).toEqual([0, '']);
});

it('ziua aleasă mută toată pagina: săptămâna, graficul, calendarul și cadranul', async () => {
  deschide(plin);
  await screen.findByText('Azi, miercuri 7 oct');
  const cadran = screen.getByRole('slider', { name: 'Ora de pe cadran' });
  // Lupa se așază la primul cadru de după deschidere.
  await waitFor(() => expect(cadran.getAttribute('aria-valuetext')).toMatch(/^12:00, puls \d+, /));
  // Ora nu trece de cea de acum.
  fireEvent.change(cadran, { target: { value: '280' } });
  expect(cadran.getAttribute('aria-valuetext')).toMatch(/^12:00/);
  fireEvent.click(within(screen.getByRole('group', { name: 'Alege ziua' })).getByRole('button', { name: /^marți 6, .*, Run \+ Lift$/ }));
  await screen.findByText('marți 6 oct');
  expect(screen.getByText('În ziua asta')).toBeTruthy();
  const grafic = screen.getByRole('slider', { name: 'Alege ziua din grafic' });
  expect(grafic.getAttribute('aria-valuetext')).toMatch(/^6 oct, \d h \d\d$/);
  fireEvent.change(grafic, { target: { value: '0' } });
  await screen.findByText('marți 8 sep');
  apasa('Arată ca tabel');
  expect(within(screen.getByRole('region', { name: 'Somn, tabel' })).getAllByRole('row')).toHaveLength(30);
  apasa(/^HRV în somn/);
  expect(screen.getByRole('region', { name: 'HRV în somn, tabel' })).toBeTruthy();
  apasa('Înapoi la azi');
  expect(screen.getByText('Azi, miercuri 7 oct')).toBeTruthy();
});

it('starea aleasă schimbă sfatul și nu pleacă nicăieri', async () => {
  deschide(plin);
  await screen.findByText('Cum te simți azi?');
  apasa('În formă');
  expect(screen.getByRole('heading', { name: 'Aleargă ușor 40 de minute' })).toBeTruthy();
  apasa('Fără energie');
  expect(screen.getByRole('heading', { name: 'Plimbare de 20 de minute' })).toBeTruthy();
  expect(cereri).toEqual([]);
});

it('fără nopți cu ceasul, pagina arată pulsul și antrenamentele și spune ce lipsește', async () => {
  deschide({ ...plin, days: plin.days.map((z) => ({ ...z, sleep: null, resting: null, hrv: null })), workouts: plin.workouts.slice(-1) });
  await screen.findByText(/apar aici după prima noapte cu ceasul la mână/);
  expect(screen.queryByRole('group', { name: 'Perioada' })).toBeNull();
  expect(screen.getByText(/^Apare după trei antrenamente cu puls/)).toBeTruthy();
  expect(screen.getByText(/^Apare după două antrenamente Run \+ Lift/)).toBeTruthy();
});

it('o citire picată păstrează ce era pe pagină și se reia la cerere; accesul pierdut cere reconectarea', async () => {
  functia(() => [{ error: 'unavailable' }, 502]);
  deschide({ ...plin, link: { ...plin.link!, left: 2 } });
  expect((await screen.findByRole('alert')).textContent).toContain('COROS nu a răspuns');
  expect(screen.getByRole('heading', { name: 'Tu față de tine' })).toBeTruthy();
  functia(() => { date = { ...plin, link: { ...plin.link!, lost: true, left: 2 } }; return [{ error: 'lost' }, 409]; });
  apasa('Încearcă din nou');
  await screen.findByText(/COROS a închis accesul/);
  apasa('Conectează din nou');
  expect(screen.getByRole('heading', { name: 'Ce ceas porți?' })).toBeTruthy();
});

it('deconectarea întreabă întâi, apoi pagina revine la alegerea ceasului', async () => {
  deschide(plin);
  await screen.findByText(/^COROS, citit ultima dată la 16:20/);
  apasa('Deconectează ceasul');
  const dialog = screen.getByRole('alertdialog');
  expect(dialog.textContent).toContain('Ștergem somnul, pulsul și antrenamentele păstrate aici.');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Păstrează' }));
  expect(cereri).toEqual([]);
  apasa('Deconectează ceasul');
  functia(() => { date = nelegat; return [{ disconnected: true }]; });
  await act(async () => { apasa('Deconectează și șterge'); });
  await screen.findByRole('heading', { name: 'Ce ceas porți?' });
  expect(cereri.map((c) => c.action)).toEqual(['disconnect']);
});
