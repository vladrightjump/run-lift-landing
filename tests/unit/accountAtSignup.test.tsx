import { cleanup, configure, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RegistrationForm } from '../../src/features/inscriere/components/RegistrationForm';
import { RegistrationSection } from '../../src/features/inscriere/components/RegistrationSection';
import { useRegistration } from '../../src/features/inscriere/hooks/useRegistration';
import { SNAPSHOT_CONFIG } from '../../src/shared/content/eventConfig';
import { saveGoogleMember } from '../../src/shared/lib/googleMember';
import { EventConfigProvider } from '../../src/shared/lib/useEventConfig';
import { functionHandler, rpcHandler } from '../support/handlers';
import { formResponse } from '../support/publicForms';
import { server } from '../support/vitest.setup';

/**
 * Contul creat la înscriere, cu steagurile din producție: Google pornit, vechiul flux oprit.
 * Restul testelor rulează cu vechiul flux, deci nu văd nimic din ce e aici. Livrarea
 * emailului și funcția reală nu sunt acoperite: rețeaua e simulată.
 */
vi.mock('../../src/shared/lib/memberAccess', () => ({
  googleClientId:'test', googleMembers:true, profilesEnabled:true,
}));

const inainte = new Date(SNAPSHOT_CONFIG.start + SNAPSHOT_CONFIG.tz).getTime() - 3 * 3_600_000;
const Formular = ({ Suprafata = RegistrationForm, redirect = false }: {
  Suprafata?: typeof RegistrationForm | typeof RegistrationSection; redirect?: boolean;
}) => {
  const stats = { count:0, participants:[], waitlist:0 };
  const reg = useRegistration({ stats, now:inainte, showToast:() => {} });
  return <EventConfigProvider override={SNAPSHOT_CONFIG}>
    <Suprafata reg={reg} stats={stats} redirect={redirect} />
  </EventConfigProvider>;
};

type Cerere = { action: string; email: string; password?: string; otp?: string };
/** Funcția `member-login` simulată; `raspuns` decide pentru fiecare cerere. */
function login(raspuns: (cerere: Cerere) => [object, number?]) {
  const cereri: Cerere[] = [];
  server.use(functionHandler('member-login', async ({ request }) => {
    const cerere = await request.json() as Cerere;
    cereri.push(cerere);
    const [body, status = 200] = raspuns(cerere);
    return HttpResponse.json(body, { status });
  }));
  return cereri;
}
const merge = (cerere: Cerere): [object] => [cerere.action === 'register' ? { sent:true } : { token:'sesiune', user_id:'ana' }];

/** Profilul simulat; întoarce numele salvate prin acțiunea `profile`. */
function profil(first_name: string, statusLaSalvare = 200) {
  const salvari: object[] = [];
  server.use(rpcHandler('google_member', async ({ request }) => {
    const { p_action, p_data } = await request.json() as { p_action: string; p_data: object };
    if (p_action === 'profile') salvari.push(p_data);
    return HttpResponse.json({ user_id:'ana', first_name, last_name:first_name && 'Veche', email:'ana@example.com', goal:'' },
      { status:p_action === 'profile' ? statusLaSalvare : 200 });
  }));
  return salvari;
}

const bifa = () => screen.queryByRole<HTMLInputElement>('checkbox', { name:/Creează-mi și un cont/ });
const scrie = (eticheta: string, value: string) => fireEvent.change(screen.getByLabelText(eticheta), { target:{ value } });
function trimite(cont: boolean) {
  const camp = (name: string, value: string) =>
    fireEvent.change(document.querySelector(`input[name="${name}"]`)!, { target:{ value } });
  camp('nume', 'Popescu');
  camp('prenume', 'Ana');
  camp('telefon', '069123456');
  camp('email', 'ana@example.com');
  scrie('Data nașterii, în format zi punct lună punct an', '15.05.1994');
  if (cont) fireEvent.click(bifa()!);
  fireEvent.click(document.querySelector('input[name="acord"]')!);
  fireEvent.click(screen.getByRole('button', { name:/Trimite înscrierea/ }));
}
async function confirma() {
  fireEvent.change(await screen.findByLabelText('Cod din email'), { target:{ value:'123456' } });
  scrie('Parolă nouă', 'o parola lunga');
  fireEvent.click(screen.getByRole('button', { name:'Creează contul' }));
}
const retrimite = () => screen.getByRole<HTMLButtonElement>('button', { name:/Retrimite codul/ });

// Formularul ține starea „se trimite” cel puțin 700 ms, iar ecranul de cont se încarcă abia apoi.
configure({ asyncUtilTimeout:3_000 });
beforeEach(() => vi.stubGlobal('matchMedia', () => ({ matches:true, addEventListener() {}, removeEventListener() {} })));
afterEach(() => { cleanup(); localStorage.clear(); vi.unstubAllGlobals(); });

describe.each([['formular', RegistrationForm], ['secțiunea de pe landing', RegistrationSection]] as const)('%s', (_nume, Suprafata) => {
  it('oferă contul nebifat și duce de la înscriere la contul gata', async () => {
    const inscrieri = formResponse();
    const cereri = login(merge);
    const salvari = profil('');
    render(<Formular Suprafata={Suprafata} />);
    expect(bifa()!.checked).toBe(false);
    trimite(true);
    await confirma();
    expect(await screen.findByText(/Contul tău e gata/)).toBeTruthy();
    expect(screen.getByRole('link', { name:/Vezi contul/ }).getAttribute('href')).toBe('/cont');
    expect(cereri.map(c => c.action)).toEqual(['register', 'confirm']);
    expect(cereri[1]).toMatchObject({ email:'ana@example.com', otp:'123456', password:'o parola lunga' });
    expect(cereri[0].password).toBeUndefined();
    expect(salvari).toEqual([{ first_name:'Ana', last_name:'Popescu', goal:'' }]);
    expect(JSON.parse(localStorage.getItem('runlift-google-member')!)).toEqual({ token:'sesiune', user_id:'ana' });
    expect(JSON.stringify(inscrieri.bodies)).not.toMatch(/parola|password|account/);
  });

  it('cine e conectat găsește numele scris, iar înscrierea ajunge în cont', async () => {
    const inscrieri = formResponse({ body:{ ok:true, linked:true } });
    profil('Ana');
    saveGoogleMember({ token:'sesiune', user_id:'ana' });
    render(<Formular Suprafata={Suprafata} redirect />);
    const camp = (name: string) => document.querySelector<HTMLInputElement>(`input[name="${name}"]`)!.value;
    await waitFor(() => expect([camp('prenume'), camp('nume'), camp('email')]).toEqual(['Ana', 'Veche', 'ana@example.com']));
    trimite(false);
    expect((await screen.findByRole('link', { name:/Vezi contul/ })).getAttribute('href')).toBe('/cont');
    expect(screen.queryByText(/Te ducem la pagina/)).toBeNull();
    expect(inscrieri.bodies[0]).toMatchObject({ mode:'registration', session:'sesiune' });
  });

  it('cine are deja un loc nu primește datele lui în formular', async () => {
    server.use(rpcHandler('google_member', () => HttpResponse.json({ user_id:'ana', first_name:'Ana', last_name:'Pop',
      email:null, goal:'', events:[{ edition:7, status:'registered', current:true }] })));
    saveGoogleMember({ token:'sesiune', user_id:'ana' });
    render(<Formular Suprafata={Suprafata} />);
    await screen.findByText(/Ai deja o înscriere la acest eveniment/);
    expect(document.querySelector<HTMLInputElement>('input[name="prenume"]')!.value).toBe('');
  });

  it('cine e deja conectat vede nota, nu bifa', () => {
    saveGoogleMember({ token:'sesiune', user_id:'ana' });
    render(<Formular Suprafata={Suprafata} />);
    expect(bifa()).toBeNull();
    expect(screen.getByRole('link', { name:'contul tău' }).getAttribute('href')).toBe('/cont');
  });
});

it('fără bifă nu cere niciun cod și păstrează redirecționarea', async () => {
  formResponse();
  const cereri = login(merge);
  render(<Formular redirect />);
  trimite(false);
  expect(await screen.findByText(/Te ducem la pagina evenimentului/)).toBeTruthy();
  expect(screen.queryByLabelText('Cod din email')).toBeNull();
  expect(cereri).toEqual([]);
});

it('codul netrimis nu atinge înscrierea și se poate cere din nou imediat', async () => {
  formResponse();
  let pornit = false;
  const cereri = login(() => pornit ? [{ sent:true }] : [{ error:'unavailable' }, 503]);
  render(<Formular redirect />);
  trimite(true);
  expect((await screen.findByRole('alert')).textContent).toContain('Nu am putut trimite codul');
  expect(screen.getByText(/Te-ai înscris, Ana/)).toBeTruthy();
  expect(screen.queryByText(/Te ducem la pagina/)).toBeNull();
  expect(screen.queryByText(/Codul pentru cont vine separat/)).toBeNull();
  pornit = true;
  fireEvent.click(retrimite());
  expect(await screen.findByText('Am trimis un cod nou.')).toBeTruthy();
  expect(screen.getByText(/Codul pentru cont vine separat/)).toBeTruthy();
  expect(retrimite().disabled).toBe(true);
  expect(cereri).toHaveLength(2);
});

it('adresa e fixă, emailul cu codul e numit, iar un cod greșit lasă drumul spre cont', async () => {
  formResponse();
  login(cerere => cerere.action === 'register' ? [{ sent:true }] : [{ error:'code' }, 401]);
  render(<Formular />);
  trimite(true);
  await confirma();
  expect((await screen.findByRole('alert')).textContent).toContain('Codul nu este valid');
  expect(screen.getByText(/Confirmă adresa de email/).textContent).toContain('ana@example.com');
  expect(retrimite().disabled).toBe(true);
  expect(screen.queryByRole('button', { name:'Schimbă emailul' })).toBeNull();
  expect(document.querySelector('script[src*="accounts.google.com"]')).toBeNull();
  expect(screen.getByRole('link', { name:'Intră în cont' }).getAttribute('href')).toBe('/cont');
  expect(localStorage.getItem('runlift-google-member')).toBeNull();
});

it('mutarea automată pe lista de așteptare păstrează contul cerut', async () => {
  const moduri: string[] = [];
  server.use(functionHandler('submit-form', async ({ request }) => {
    const { mode } = await request.json() as { mode: string };
    moduri.push(mode);
    return mode === 'registration' ? HttpResponse.json({ message:'event_full' }, { status:400 }) : HttpResponse.json({ ok:true });
  }));
  login(merge);
  render(<Formular />);
  trimite(true);
  expect(await screen.findByLabelText('Cod din email')).toBeTruthy();
  expect(screen.getByText(/Ești pe lista de așteptare/)).toBeTruthy();
  expect(moduri).toEqual(['registration', 'waitlist']);
});

it('o înscriere respinsă nu cere cod', async () => {
  formResponse({ status:500, body:{ message:'eroare' } });
  const cereri = login(merge);
  render(<Formular />);
  trimite(true);
  expect(await screen.findByText('Ceva n-a mers')).toBeTruthy();
  expect(cereri).toEqual([]);
});

it('numele existent rămâne, iar un profil nesalvat duce tot spre cont', async () => {
  formResponse();
  login(merge);
  const salvari = profil('Anca');
  const prima = render(<Formular />);
  trimite(true);
  await confirma();
  expect(await screen.findByText(/Contul tău e gata/)).toBeTruthy();
  expect(salvari).toEqual([]);
  prima.unmount();
  localStorage.clear();
  profil('', 500);
  render(<Formular />);
  trimite(true);
  await confirma();
  expect((await screen.findByRole('alert')).textContent).toContain('Verifică datele profilului');
  await waitFor(() => expect(screen.getByRole('link', { name:/Vezi contul/ })).toBeTruthy());
});
