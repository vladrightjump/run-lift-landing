import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { HttpResponse } from 'msw';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ContPage } from '../../src/features/cont/ContPage';
import { saveGoogleMember } from '../../src/shared/lib/googleMember';
import type { Dashboard } from '../../src/shared/lib/member';
import { antrenament, member, panou } from '../support/builders/member';
import { functionHandler, rpcHandler } from '../support/handlers';
import { server } from '../support/vitest.setup';
import { SetariTelegram } from '../../src/features/cont/components/SetariTelegram';
import type { Panou } from '../../src/features/cont/data/usePanou';

/** Contul deschis din Telegram, cu steagurile din producție. Rețeaua e simulată. */
vi.mock('../../src/shared/lib/memberAccess', () => ({ googleClientId: 'test', googleMembers: true, profilesEnabled: true }));

const COD = 'c'.repeat(32);
beforeEach(() => { vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {}, removeEventListener() {} })); });
afterEach(() => { vi.unstubAllGlobals(); localStorage.clear(); sessionStorage.clear(); window.history.replaceState(null, '', '/'); });
const apasa = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const sesiune = () => JSON.parse(localStorage.getItem('runlift-google-member') ?? 'null')?.token;

/** Conturile după token; întoarce acțiunile primite. */
function conturi(profile: Record<string, object>, panoul: Partial<Dashboard> = {}) {
  const actiuni: string[] = [];
  server.use(rpcHandler('google_member', async ({ request }) => {
    const { p_token, p_action } = await request.json() as { p_token: string; p_action: string };
    if (!['read', 'dashboard'].includes(p_action)) actiuni.push(`${p_action} ${p_token}`);
    const cont = { ...member, user_id: p_token, group_status: 'approved', schedule_access: true, ...profile[p_token] };
    return HttpResponse.json(p_action === 'read' ? cont
      : panou({ user_id: p_token, linked: true, telegram_name: 'Ana Pop', upcoming: [antrenament(2)], ...panoul }));
  }));
  return actiuni;
}
function link(...raspunsuri: (object | null)[]) {
  const cereri: object[] = [];
  server.use(rpcHandler('member_entry', async ({ request }) => {
    cereri.push(await request.json() as object);
    const raspuns = raspunsuri.shift();
    return raspuns ? HttpResponse.json(raspuns) : new HttpResponse(null, { status: 500 });
  }));
  window.history.replaceState(null, '', '/cont#intra=' + COD);
  return cereri;
}
const confirma = { status: 'confirm', name: 'Ana Pop' };

it('arată al cui e contul și intră abia după confirmare', async () => {
  conturi({ nou: { email: null } });
  const cereri = link(confirma, { status: 'open', token: 'nou', user_id: 'nou' });
  render(<ContPage />);
  await screen.findByRole('heading', { name: 'Ești Ana Pop?' });
  expect(window.location.href).not.toContain(COD);
  expect(sesiune()).toBeUndefined();
  apasa('Da, intră în cont');
  await screen.findByRole('button', { name: 'Vin' });
  expect(screen.getByRole('tab', { name: 'Acum' }).getAttribute('aria-selected')).toBe('true');
  expect(cereri).toEqual([{ p_code: COD, p_confirm: false }, { p_code: COD, p_confirm: true }]);
});

it('„Nu sunt eu” nu atinge sesiunea deschisă', async () => {
  saveGoogleMember({ token: 'vechi', user_id: 'vechi' });
  const actiuni = conturi({ vechi: { first_name: 'Maria' } });
  const cereri = link(confirma);
  render(<ContPage />);
  await screen.findByText(/Ești deja conectat aici ca Maria Popescu/);
  apasa('Nu sunt eu');
  await screen.findByRole('heading', { name: 'Nu te-am conectat' });
  apasa('Mergi la Contul meu');
  await screen.findByRole('heading', { name: /^Maria/ });
  expect([sesiune(), actiuni, cereri.length]).toEqual(['vechi', [], 1]);
});

it('înlocuiește sesiunea altui cont și o închide pe cea veche', async () => {
  saveGoogleMember({ token: 'vechi', user_id: 'vechi' });
  const actiuni = conturi({ vechi: { first_name: 'Maria' }, nou: { first_name: 'Ana' } });
  link(confirma, { status: 'open', token: 'nou', user_id: 'nou' });
  render(<ContPage />);
  await screen.findByRole('heading', { name: 'Ești Ana Pop?' });
  apasa('Da, intră în cont');
  await screen.findByRole('heading', { name: /^Ana/ });
  await waitFor(() => expect(actiuni).toEqual(['logout vechi']));
  expect(sesiune()).toBe('nou');
});

it('un link expirat arată cum se cere altul, iar un al doilea link merge în aceeași filă', async () => {
  link({ status: 'expired', bot_username: 'RunLiftBot' }, confirma);
  render(<ContPage />);
  await screen.findByRole('heading', { name: 'Linkul a expirat' });
  expect(screen.getByRole('link', { name: /Cere alt link/ }).getAttribute('href')).toBe('https://t.me/RunLiftBot?start=cont');
  act(() => {
    window.history.replaceState(null, '', '/cont#intra=' + 'd'.repeat(32));
    window.dispatchEvent(new Event('hashchange'));
  });
  await screen.findByRole('heading', { name: 'Ești Ana Pop?' });
  expect(window.location.hash).toBe('');
});

it('fără rețea, același link se poate reîncerca, la verificare și la confirmare', async () => {
  conturi({});
  const cereri = link(null, confirma, null, { status: 'open', token: 'nou', user_id: 'nou' });
  render(<ContPage />);
  await screen.findByText(/nu a putut fi verificat/);
  apasa('Încearcă din nou');
  await screen.findByRole('heading', { name: 'Ești Ana Pop?' });
  apasa('Da, intră în cont');
  await screen.findByText(/nu a putut fi deschis/);
  apasa('Da, intră în cont');
  await screen.findByRole('button', { name: 'Vin' });
  expect(cereri).toHaveLength(4);
});

it('cine a plecat din grup între timp află de ce nu intră', async () => {
  link(confirma, { status: 'not_member' });
  render(<ContPage />);
  await screen.findByRole('heading', { name: 'Ești Ana Pop?' });
  apasa('Da, intră în cont');
  await screen.findByText(/Nu mai ești în grupul din Telegram/);
  expect(sesiune()).toBeUndefined();
});

it('linkul de eveniment deschide contul și pleacă spre înscriere, nu spre panou', async () => {
  // Navigarea o verifică `tests/e2e/google.spec.ts`: jsdom nu poate părăsi pagina.
  vi.spyOn(console, 'error').mockImplementation(() => {});
  link(confirma, { status: 'open', token: 'nou', user_id: 'nou' });
  conturi({});
  window.history.replaceState(null, '', '/cont?eveniment#intra=' + COD);
  render(<ContPage />);
  await screen.findByText(/apoi completezi înscrierea/);
  apasa('Da, mergi la înscriere');
  await waitFor(() => expect(sesiune()).toBe('nou'));
  expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Se deschide…' }).disabled).toBe(true);
  expect(screen.queryByRole('tab', { name: 'Acum' })).toBeNull();
});

it('un link de eveniment expirat cere altul de același fel și lasă drumul spre formular', async () => {
  link({ status: 'expired', bot_username: 'RunLiftBot' });
  window.history.replaceState(null, '', '/cont?eveniment#intra=' + COD);
  render(<ContPage />);
  await screen.findByText(/Scrie \/eveniment botului/);
  expect(screen.getByRole('link', { name: /Cere alt link/ }).getAttribute('href')).toBe('https://t.me/RunLiftBot?start=eveniment');
  expect(screen.getByRole('link', { name: /Mergi la înscriere/ }).getAttribute('href')).toBe('/inscriere');
});

it('fără link, pagina arată conectarea obișnuită', async () => {
  window.history.replaceState(null, '', '/cont');
  render(<ContPage />);
  expect(await screen.findByRole('heading', { name: 'Intră în cont' })).toBeTruthy();
});

// ── Emailul adăugat din cont ────────────────────────────────────────────────

type Pas = { action: string; email: string; otp: string; session: string };
function login(...raspunsuri: [object, number?][]) {
  const cereri: Pas[] = [];
  server.use(functionHandler('member-login', async ({ request }) => {
    cereri.push(await request.json() as Pas);
    const [corp, status = 200] = raspunsuri.shift()!;
    return HttpResponse.json(corp, { status });
  }));
  return cereri;
}
async function panaLaCod(profil: object = { email: null }) {
  saveGoogleMember({ token: 'tg', user_id: 'tg' });
  const profile: Record<string, object> = { tg: profil };
  conturi(profile);
  render(<ContPage />);
  fireEvent.click(await screen.findByRole('tab', { name: 'Cont' }));
  fireEvent.change(screen.getByLabelText('Adresa de email'), { target: { value: 'ana@example.com' } });
  apasa('Trimite codul');
  fireEvent.change(await screen.findByLabelText('Cod din email'), { target: { value: '123456' } });
  return profile;
}

it('un cont fără nume și email se deschide, iar Telegramul nu se deconectează', async () => {
  saveGoogleMember({ token: 'tg', user_id: 'tg' });
  conturi({ tg: { first_name: '', last_name: '', email: null, online: false, online_request: 'pending' } });
  render(<ContPage />);
  await screen.findByRole('heading', { name: 'Bine ai venit!' });
  const spre = await screen.findByRole('button', { name: 'adaugă întâi un email' });
  expect(screen.queryByRole('button', { name: 'Deconectează Telegram' })).toBeNull();
  expect(screen.getByText(/Primești un mesaj în Telegram când decid/)).toBeTruthy();
  fireEvent.click(spre);
  expect(document.activeElement).toBe(screen.getByRole('region', { name: 'Adaugă un email' }));
});

it('un email liber apare în cont și formularul dispare', async () => {
  const cereri = login([{ sent: true }], [{ error: 'code' }, 401], [{ status: 'added' }]);
  const profile = await panaLaCod();
  apasa('Confirmă emailul');
  await screen.findByText(/Codul nu este valid/);
  profile.tg = { email: 'ana@example.com' };
  apasa('Confirmă emailul');
  await screen.findByText('ana@example.com');
  expect(screen.queryByRole('region', { name: 'Adaugă un email' })).toBeNull();
  expect(screen.getByRole('button', { name: 'Deconectează Telegram' })).toBeTruthy();
  expect(cereri.map((c) => [c.action, c.session])).toEqual([['attach', 'tg'], ['attach_confirm', 'tg'], ['attach_confirm', 'tg']]);
});

it('conturile se unesc doar cu acord, apoi se deschide contul unit', async () => {
  const cereri = login([{ sent: true }], [{ status: 'exists' }], [{ sent: true }], [{ status: 'exists' }],
    [{ status: 'combined', token: 'unit', user_id: 'unit' }]);
  const profile = await panaLaCod();
  profile.unit = { first_name: 'Anca', email: 'ana@example.com' };
  apasa('Confirmă emailul');
  await screen.findByText(/Unirea nu poate fi anulată/);
  apasa('Nu le uni');
  expect(sesiune()).toBe('tg');
  apasa('Trimite codul');
  fireEvent.change(await screen.findByLabelText('Cod din email'), { target: { value: '654321' } });
  apasa('Confirmă emailul');
  await screen.findByRole('heading', { name: 'Ai deja un cont' });
  expect(cereri.some((c) => c.action === 'attach_combine')).toBe(false);
  apasa('Unește conturile');
  await screen.findByRole('heading', { name: /^Anca/ });
  expect(sesiune()).toBe('unit');
  expect(cereri.at(-1)).toMatchObject({ action: 'attach_combine', otp: '654321', session: 'tg' });
});

it.each([['other_telegram', /alt cont de Telegram.*organizator/], ['organizer', /drepturi de organizator.*organizator principal/]])(
  'refuzul %s trimite la un organizator', async (error, text) => {
    login([{ sent: true }], [{ error }, 409]);
    await panaLaCod();
    apasa('Confirmă emailul');
    await screen.findByText(text);
    expect(sesiune()).toBe('tg');
  });

it.each([['group_blocked', /Un organizator ți-a oprit accesul/], ['altceva', /Schimbarea nu a fost salvată/]])(
  'deconectarea refuzată cu %s spune de ce', async (motiv, text) => {
    const sursa = { panou: { linked: true, telegram_name: 'Ana' }, trimite: () => Promise.reject(new Error(motiv)) } as unknown as Panou;
    render(<SetariTelegram sursa={sursa} faraEmail={false} spreEmail={() => {}} />);
    apasa('Deconectează Telegram');
    apasa('Sigur deconectezi?');
    await screen.findByText(text);
  });
