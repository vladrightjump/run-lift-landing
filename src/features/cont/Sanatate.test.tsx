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
/** Versiunea textului de acord; se schimbă numai odată cu textul. */
const ACORD = '2026-12-25-2';
const plin = dateCeas(AZI);
type DateCeas = ReturnType<typeof dateCeas>;
const nelegat: DateCeas = { access: true, brands: ['coros'], link: null, days: [], workouts: [] };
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
const taburi = () => within(screen.getByRole('tablist', { name: 'Secțiunile contului' })).getAllByRole('tab').map((t) => t.textContent);
const vederea = (name: string) => fireEvent.click(screen.getByRole('tab', { name }));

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
  expect(cereri).toEqual([{ action: 'start', session: 'sesiune', provider: 'coros', consent: ACORD }]);
});

it('la întoarcerea de la COROS leagă ceasul o dată, scoate codul din adresă și aduce zilele pe bucăți', async () => {
  let left = 90;
  functia(({ action }) => {
    if (action === 'sync') left = Math.max(0, left - 45);
    date = { ...plin, days: plin.days.slice(left), link: { ...plin.link!, left } };
    return [action === 'sync' ? { left } : { linked: true }];
  });
  deschide(nelegat, '/cont?code=cod&state=stare&utm_source=x');
  await screen.findByRole('heading', { name: 'Ziua în cifre' });
  await waitFor(() => expect(cereri.map((c) => c.action)).toEqual(['finish', 'sync', 'sync']));
  expect(cereri[0]).toMatchObject({ code: 'cod', state: 'stare' });
  expect(window.location.search + window.location.hash).toBe('?utm_source=x#sanatate');
  await waitFor(() => expect(screen.queryByText(/Aducem zilele/)).toBeNull());
});

it('un acord refuzat la COROS nu leagă nimic și o spune', async () => {
  deschide(nelegat, '/cont?error=access_denied&state=stare');
  expect((await screen.findByRole('alert')).textContent).toContain('Nu ai dat acordul');
  expect([cereri.length, window.location.search]).toEqual([0, '']);
});

it('trecerea pe Suunto spune ce se șterge, cere acordul pentru el și nu citește ceasul vechi cât se leagă', async () => {
  const doua = { ...plin, brands: ['coros', 'suunto'] } satisfies DateCeas;
  const { unmount } = deschide(doua);
  await screen.findByRole('heading', { name: 'Ziua în cifre' });
  apasa('Schimbă ceasul');
  apasa(/^Suunto/);
  expect(screen.getByText('Când Suunto e conectat, ștergem de aici datele aduse de la COROS.')).toBeTruthy();
  expect(screen.getByText(/^Run \+ Lift va păstra din contul tău Suunto/)).toBeTruthy();
  fireEvent.click(screen.getByRole('checkbox', { name: /^Sunt de acord/ }));
  functia(() => [{ url: 'https://mcp.coros.com/' }]);
  apasa('Conectează Suunto');
  await screen.findByRole('alert');
  expect(cereri).toEqual([{ action: 'start', session: 'sesiune', provider: 'suunto', consent: ACORD }]);
  unmount();
  cereri = [];
  let leaga = () => {};
  const legat = new Promise<void>((gata) => { leaga = gata; });
  server.use(functionHandler('watch-coros', async ({ request }) => {
    cereri.push(await request.json() as Cerere);
    if (cereri.length === 1) await legat;
    date = { ...doua, link: { ...plin.link!, provider: 'suunto', left: 0 } };
    return HttpResponse.json({ linked: true });
  }));
  deschide({ ...doua, link: { ...plin.link!, left: 4 } }, '/cont?code=cod&state=stare');
  await screen.findByText('Se leagă ceasul…');
  await screen.findByRole('heading', { name: 'Ziua în cifre' });
  expect(cereri.map((c) => c.action)).toEqual(['finish']);
  leaga();
  await screen.findByText(/^Suunto, citit ultima dată/);
  expect(cereri.map((c) => c.action)).toEqual(['finish']);
});

it('merge și cu baza dinaintea mai multor mărci: rămâne COROS, fără schimbarea ceasului', async () => {
  const { brands: _, ...vechi } = plin;
  deschide(vechi as DateCeas);
  await screen.findByRole('heading', { name: 'Ziua în cifre' });
  expect(screen.queryByRole('button', { name: 'Schimbă ceasul' })).toBeNull();
});

it('Garmin trimite singur: până la prima sincronizare pagina spune ce urmează, apoi arată cifrele și fără încărcare', async () => {
  const garmin = { ...plin, brands: ['coros', 'garmin'], link: { ...plin.link!, provider: 'garmin', synced_at: null, fitness: null }, days: [], workouts: [] } satisfies DateCeas;
  const { unmount } = deschide(garmin);
  await screen.findByText(/^Garmin e conectat\. Zilele apar aici după ce se sincronizează ceasul/);
  expect(cereri).toEqual([]);
  unmount();
  deschide({ ...garmin, link: { ...garmin.link, synced_at: plin.link!.synced_at }, days: plin.days.map((z) => ({ ...z, stats: { kcal: 640, steps: 9100 } })) });
  await screen.findByRole('heading', { name: 'Ziua în cifre' });
  expect(screen.getByText('640 kcal')).toBeTruthy();
  expect(screen.queryByText(/^Garmin e conectat/)).toBeNull();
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
  vederea('Corp');
  const grafic = screen.getByRole('slider', { name: 'Alege ziua din grafic' });
  expect(grafic.getAttribute('aria-valuetext')).toMatch(/^6 oct, \d h \d\d$/);
  fireEvent.change(grafic, { target: { value: '0' } });
  expect(grafic.getAttribute('aria-valuetext')).toMatch(/^8 sep, /);
  fireEvent.click(screen.getAllByRole('button', { name: 'Arată ca tabel' })[1]);
  expect(within(screen.getByRole('region', { name: 'Somn, tabel' })).getAllByRole('row')).toHaveLength(30);
  apasa(/^HRV în somn/);
  expect(screen.getByRole('region', { name: 'HRV în somn, tabel' })).toBeTruthy();
  vederea('Ziua');
  await screen.findByText('marți 8 sep');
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
  deschide({ ...plin, days: plin.days.map((z) => ({ ...z, sleep: null, resting: null, hrv: null, stats: null })), workouts: plin.workouts.slice(-1) });
  await screen.findByText(/^Apare după trei antrenamente cu puls/);
  vederea('Corp');
  expect(screen.getByText(/apar aici după prima noapte cu ceasul la mână/)).toBeTruthy();
  expect(screen.queryByRole('group', { name: 'Perioada' })).toBeNull();
  expect(screen.queryByRole('heading', { name: 'Încărcarea ta' })).toBeNull();
  vederea('Antrenament');
  expect(screen.getByText(/^Apare după două antrenamente Run \+ Lift/)).toBeTruthy();
  vederea('Alergare');
  expect(screen.getByText(/^Apare după câteva alergări/)).toBeTruthy();
  expect(screen.getByText(/^Apare după două alergări/)).toBeTruthy();
});

it('o citire picată păstrează ce era pe pagină și se reia la cerere; accesul pierdut cere reconectarea', async () => {
  functia(() => [{ error: 'unavailable' }, 502]);
  deschide({ ...plin, link: { ...plin.link!, left: 2 } });
  expect((await screen.findByRole('alert')).textContent).toContain('Nu am putut citi');
  expect(screen.getByRole('heading', { name: 'Ziua în cifre' })).toBeTruthy();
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
  expect(dialog.textContent).toContain('Ștergem toate datele aduse de la ceas și păstrate aici.');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Păstrează' }));
  expect(cereri).toEqual([]);
  apasa('Deconectează ceasul');
  functia(() => { date = nelegat; return [{ disconnected: true }]; });
  await act(async () => { apasa('Deconectează și șterge'); });
  await screen.findByRole('heading', { name: 'Ce ceas porți?' });
  expect(cereri.map((c) => c.action)).toEqual(['disconnect']);
});

it('săptămânile, zonele și lista antrenamentelor; un rând deschide antrenamentul cu ture', async () => {
  deschide(plin);
  await screen.findByRole('heading', { name: 'Ziua în cifre' });
  vederea('Antrenament');
  const saptamana = screen.getByRole('slider', { name: 'Alege săptămâna' });
  expect(saptamana.getAttribute('aria-valuetext')).toBe('5 oct – 7 oct, 0 h 50');
  fireEvent.click(within(screen.getByRole('group', { name: 'Ce arată săptămânile' })).getByRole('button', { name: 'Calorii' }));
  expect(saptamana.getAttribute('aria-valuetext')).toMatch(/^5 oct – 7 oct, \d+ kcal$/);
  fireEvent.change(screen.getByRole('slider', { name: 'Alege săptămâna' }), { target: { value: '10' } });
  expect(screen.getByText(/^Săptămâna din 28 sep\. Zonele se calculează din pulsul tău de prag, 168/)).toBeTruthy();
  expect(screen.getByText('puls 160–167')).toBeTruthy();
  apasa('Arată ca tabel');
  expect(within(screen.getByRole('region', { name: 'Săptămână de săptămână, tabel' })).getAllByRole('row')).toHaveLength(13);

  fireEvent.click(within(screen.getByRole('group', { name: 'Ce antrenamente vezi' })).getByRole('button', { name: 'Run + Lift' }));
  const randuri = screen.getAllByRole('button', { name: /^Run \+ Lift.* kcal/ });
  expect(randuri).toHaveLength(10);
  fireEvent.click(randuri[0]);
  const fisa = screen.getByRole('dialog', { name: 'Run + Lift' });
  expect(fisa.textContent).toContain('marți, 6 oct, ora 19:00');
  expect(within(fisa).getByText('Calorii')).toBeTruthy();
  expect(within(within(fisa).getByRole('region', { name: 'Ture, tabel' })).getAllByRole('rowheader').map((r) => r.textContent))
    .toEqual(['Alergare 1', 'Exerciții', 'Alergare 2', 'Exerciții', 'Alergare 3', 'Exerciții']);
  fireEvent.click(within(fisa).getByRole('button', { name: 'Închide' }));
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('forma la alergare: pragul, timpii estimați și ritmul alergării alese', async () => {
  deschide(plin);
  await screen.findByRole('heading', { name: 'Ziua în cifre' });
  vederea('Alergare');
  const valoare = (nume: string) => screen.getByText(nume).nextElementSibling!.textContent;
  expect([valoare('Ritm de prag'), valoare('10 km'), valoare('Maraton')]).toEqual(['4:42 /kmacum patru săptămâni 4:46 /km', '46:304:39 /km', '3:37:005:09 /km']);
  fireEvent.change(screen.getByRole('slider', { name: 'Alege alergarea' }), { target: { value: '0' } });
  apasa('Deschide alergarea');
  expect(screen.getByRole('dialog', { name: 'Alergare' }).textContent).toContain('sâmbătă, 11 iul');
});

it('textul nou al acordului cere bifa, apoi zilele se aduc din nou', async () => {
  functia(({ action }) => {
    if (action === 'consent') date = { ...plin, link: { ...plin.link!, left: 90 } };
    if (action === 'sync') date = plin;
    return [action === 'sync' ? { left: 0 } : { agreed: true }];
  });
  deschide({ ...plin, link: { ...plin.link!, agreed: false, fitness: null, left: 4 }, days: plin.days.map((z) => ({ ...z, stats: null })), workouts: plin.workouts.map((a) => ({ ...a, details: null })) });
  await screen.findByRole('heading', { name: 'Acordul tău s-a schimbat' });
  expect(screen.queryByRole('heading', { name: 'Ziua în cifre' })).toBeNull();
  expect(cereri).toEqual([]);
  fireEvent.click(screen.getByRole('checkbox', { name: /^Sunt de acord/ }));
  apasa('Sunt de acord, adu datele');
  await screen.findByRole('heading', { name: 'Ziua în cifre' });
  await waitFor(() => expect(cereri.map((c) => [c.action, c.consent])).toEqual([['consent', ACORD], ['sync', undefined]]));
  expect(screen.queryByRole('heading', { name: 'Acordul tău s-a schimbat' })).toBeNull();
});
