import { act, cleanup, configure, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { HttpResponse } from 'msw';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RegistrationForm } from '../../src/features/inscriere/components/RegistrationForm';
import { RegistrationSection } from '../../src/features/inscriere/components/RegistrationSection';
import { useRegistration } from '../../src/features/inscriere/hooks/useRegistration';
import { SNAPSHOT_CONFIG } from '../../src/shared/content/eventConfig';
import { saveGoogleMember, signOutGoogle } from '../../src/shared/lib/googleMember';
import * as member from '../../src/shared/lib/member';
import { EventConfigProvider } from '../../src/shared/lib/useEventConfig';
import { deferred } from '../support/deferred';
import { rpcHandler } from '../support/handlers';
import { incheiate } from '../support/incheiate';
import { formResponse } from '../support/publicForms';
import { server } from '../support/vitest.setup';

/**
 * Ce a scris omul rămâne: după o trimitere eșuată, după închiderea ferestrei și la trecerea
 * dintr-un formular în celălalt. Se golește doar după o înscriere reușită, și stă numai în
 * memorie. Harnașamentul face ce face `Landing`: pagina mereu montată, fereastra vine și pleacă.
 */
vi.mock('../../src/shared/lib/memberAccess', () => ({
  googleClientId:'test', googleMembers:true, profilesEnabled:true,
}));

const inainte = new Date(SNAPSHOT_CONFIG.start + SNAPSHOT_CONFIG.tz).getTime() - 3 * 3_600_000;

const showToast = vi.fn();

const Formulare = ({ ocupate }: { ocupate: number }) => {
  const stats = { count:ocupate, participants:[], waitlist:0 };
  const reg = useRegistration({ stats, now:inainte, showToast });
  const [deschisa, setDeschisa] = useState(false);
  return <>
    <button type="button" onClick={() => setDeschisa(!deschisa)}>Fereastra</button>
    <RegistrationSection reg={reg} stats={stats} />
    {deschisa && <div data-testid="fereastra"><RegistrationForm reg={reg} stats={stats} /></div>}
  </>;
};
const randeaza = (ocupate = 0) =>
  render(<EventConfigProvider override={SNAPSHOT_CONFIG}><Formulare ocupate={ocupate} /></EventConfigProvider>);

const deschideSauInchide = () => fireEvent.click(screen.getByRole('button', { name:'Fereastra' }));
const pagina = () => document.querySelector<HTMLElement>('#inscriere')!;
const fereastra = () => screen.getByTestId('fereastra');
const camp = (loc: HTMLElement, nume: string) => loc.querySelector<HTMLInputElement>(`input[name="${nume}"]`)!;
const dataScrisa = (loc: HTMLElement) =>
  within(loc).getByLabelText<HTMLInputElement>('Data nașterii, în format zi punct lună punct an');
const scrie = (loc: HTMLElement, nume: string, value: string) => fireEvent.change(camp(loc, nume), { target:{ value } });
const scrieData = (loc: HTMLElement, value: string) => fireEvent.change(dataScrisa(loc), { target:{ value } });
const contul = (loc: HTMLElement) => within(loc).getByRole<HTMLInputElement>('checkbox', { name:/Creează-mi și un cont/ });

const SCRIS = { nume:'Popescu', prenume:'Ana', telefon:'069123456', email:'ana@example.com' };
const stare = (loc: HTMLElement) => ({
  nume:camp(loc, 'nume').value,
  prenume:camp(loc, 'prenume').value,
  telefon:camp(loc, 'telefon').value,
  email:camp(loc, 'email').value,
  data:dataScrisa(loc).value,
  acord:camp(loc, 'acord').checked,
  cont:contul(loc).checked,
});
const COMPLET = { ...SCRIS, data:'15.05.1994', acord:true, cont:false };
const GOL = { nume:'', prenume:'', telefon:'', email:'', data:'', acord:false, cont:false };

function completeaza(loc: HTMLElement) {
  for (const [nume, value] of Object.entries(SCRIS)) scrie(loc, nume, value);
  scrieData(loc, '15.05.1994');
  fireEvent.click(camp(loc, 'acord'));
}
const trimite = (loc: HTMLElement, buton = 'Trimite înscrierea') =>
  fireEvent.click(within(loc).getByRole('button', { name:buton }));
const reincearca = async (loc: () => HTMLElement) =>
  fireEvent.click(await within(loc()).findByRole('button', { name:'Încearcă din nou' }));
const marcate = (loc: HTMLElement) =>
  [...loc.querySelectorAll('input[aria-invalid="true"]')].map((i) => i.getAttribute('name') ?? i.getAttribute('data-camp'));

// Formularul ține starea „se trimite” cel puțin 700 ms.
configure({ asyncUtilTimeout:3_000 });
beforeEach(() => {
  showToast.mockClear();
  vi.stubGlobal('matchMedia', () => ({ matches:true, addEventListener() {}, removeEventListener() {} }));
});
afterEach(() => { cleanup(); localStorage.clear(); sessionStorage.clear(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('după o trimitere eșuată', () => {
  it.each([
    ['formularul din pagină', pagina, 0, 'Trimite înscrierea'],
    ['fereastră', fereastra, 0, 'Trimite înscrierea'],
    ['lista de așteptare', pagina, SNAPSHOT_CONFIG.slots.total, 'Intră pe lista de așteptare'],
    ['lista de așteptare, din fereastră', fereastra, SNAPSHOT_CONFIG.slots.total, 'Intră pe lista de așteptare'],
  ])('%s: „Încearcă din nou” arată tot ce fusese scris', async (_nume, loc, ocupate, buton) => {
    formResponse({ networkError:true });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    randeaza(ocupate);
    if (loc === fereastra) deschideSauInchide();
    completeaza(loc());
    trimite(loc(), buton);
    await reincearca(loc);
    expect(stare(loc())).toEqual(COMPLET);
  });

  it('bifa pentru cont rămâne cum a fost pusă', async () => {
    formResponse({ networkError:true });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    randeaza();
    completeaza(pagina());
    fireEvent.click(contul(pagina()));
    trimite(pagina());
    await reincearca(pagina);
    expect(contul(pagina()).checked).toBe(true);
  });

  it('a doua trimitere pleacă o singură dată, cu aceleași date și aceleași dovezi anti-bot', async () => {
    // Ceasul sare câte un minut înaintea fiecărei trimiteri: un cronometru repornit după eșec
    // ar număra doar ultimul minut sau nimic.
    const acum = Date.now.bind(Date);
    let sarit = 0;
    vi.spyOn(Date, 'now').mockImplementation(() => acum() + sarit);
    const picate = formResponse({ networkError:true });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    randeaza();
    completeaza(pagina());
    sarit += 60_000;
    trimite(pagina());
    await reincearca(pagina);
    const reusite = formResponse();
    const buton = within(pagina()).getByRole('button', { name:'Trimite înscrierea' });
    sarit += 60_000;
    // Amândouă apăsările înainte ca formularul să dispară, deci doar garda din hook o oprește pe a doua.
    act(() => { buton.click(); buton.click(); });
    await within(pagina()).findByRole('button', { name:'Înscrie altă persoană' });

    expect(picate.count).toBe(1);
    expect(reusite.count).toBe(1);
    const [prima, aDoua] = [picate.bodies[0], reusite.bodies[0]];
    expect(aDoua.data).toEqual(prima.data);
    expect(aDoua.hp).toBe('');
    expect(aDoua.elapsed as number).toBeGreaterThanOrEqual((prima.elapsed as number) + 60_000);
  });

  it('ce a scris omul nu ajunge în stocare, în adresă sau în rapoartele de eroare', async () => {
    formResponse({ networkError:true });
    const rapoarte = vi.spyOn(console, 'error').mockImplementation(() => {});
    randeaza();
    completeaza(pagina());
    trimite(pagina());
    await reincearca(pagina);

    const urme = JSON.stringify([{ ...localStorage }, { ...sessionStorage }, window.location.href, history.state, rapoarte.mock.calls]);
    for (const valoare of [...Object.values(SCRIS), '15.05.1994', '1994-05-15']) expect(urme).not.toContain(valoare);
  });
});

describe('fereastra și formularul din pagină împart ce s-a scris', () => {
  it('închisă și redeschisă, fereastra arată tot; la fel formularul din pagină', () => {
    randeaza();
    deschideSauInchide();
    completeaza(fereastra());
    fireEvent.click(contul(fereastra()));
    const scris = { ...COMPLET, cont:true };
    deschideSauInchide();
    expect(stare(pagina())).toEqual(scris);
    deschideSauInchide();
    expect(stare(fereastra())).toEqual(scris);
  });

  it('o cifră ștearsă din data nașterii într-unul nu golește data din celălalt', () => {
    randeaza();
    scrieData(pagina(), '15.05.1994');
    deschideSauInchide();
    scrieData(fereastra(), '15.05.199');
    expect(dataScrisa(fereastra()).value).toBe('15.05.199');
    expect(dataScrisa(pagina()).value).toBe('15.05.199');
    deschideSauInchide();
    expect(dataScrisa(pagina()).value).toBe('15.05.199');
  });

  it('semnele roșii apar doar în formularul trimis', () => {
    randeaza();
    deschideSauInchide();
    trimite(fereastra());
    expect(marcate(fereastra())).toHaveLength(6);
    expect(marcate(pagina())).toEqual([]);
    deschideSauInchide();
    expect(marcate(pagina())).toEqual([]);

    trimite(pagina());
    deschideSauInchide();
    expect(marcate(pagina())).toHaveLength(6);
    expect(marcate(fereastra())).toEqual([]);
  });

  it('semnul dispare și când câmpul e corectat din celălalt formular', () => {
    randeaza();
    trimite(pagina());
    deschideSauInchide();
    scrie(fereastra(), 'nume', 'Popescu');
    expect(marcate(pagina())).not.toContain('nume');
    expect(marcate(pagina())).toContain('prenume');
  });
});

describe('după o înscriere reușită', () => {
  it('amândouă formularele sunt goale', async () => {
    formResponse();
    randeaza();
    deschideSauInchide();
    completeaza(fereastra());
    trimite(fereastra());
    fireEvent.click(await within(fereastra()).findByRole('button', { name:'Înscrie altă persoană' }));
    expect(stare(fereastra())).toEqual(GOL);
    expect(stare(pagina())).toEqual(GOL);
  });
});

describe('focusul merge pe un câmp vizibil', () => {
  it.each([
    ['data nașterii', (loc: HTMLElement) => scrieData(loc, '15.05'), dataScrisa],
    ['acordul', (loc: HTMLElement) => fireEvent.click(camp(loc, 'acord')), (loc: HTMLElement) => camp(loc, 'acord')],
  ])('când singura greșeală e %s', (_nume, strica, asteptat) => {
    randeaza();
    completeaza(pagina());
    strica(pagina());
    trimite(pagina());
    expect(document.activeElement).toBe(asteptat(pagina()));
  });
});

describe('o valoare pusă în câmp fără eveniment de scriere (unele completări automate)', () => {
  function completeazaAutomat(loc: HTMLElement) {
    for (const [nume, value] of Object.entries(SCRIS)) camp(loc, nume).value = value;
    camp(loc, 'acord').checked = true;
    contul(loc).checked = true;
    // Un câmp scris de mână redesenează formularul, cum o face și cronometrul paginii.
    scrieData(loc, '15.05.1994');
  }

  it.each([['formularul din pagină', pagina], ['fereastră', fereastra]])('%s: rămâne, pleacă și supraviețuiește unui eșec', async (_nume, loc) => {
    const cereri = formResponse({ networkError:true });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    randeaza();
    if (loc === fereastra) deschideSauInchide();
    completeazaAutomat(loc());
    expect(stare(loc())).toEqual({ ...COMPLET, cont:true });
    trimite(loc());
    await reincearca(loc);
    expect(cereri.bodies[0].data).toMatchObject({ nume:'Ana Popescu', telefon:'069123456', email:'ana@example.com', acord:true });
    expect(stare(loc())).toEqual({ ...COMPLET, cont:true });
  });
});

/**
 * Ce completează contul urmează contul: nu e scris de om, deci dispare odată cu el.
 * Ce a scris sau a schimbat omul rămâne.
 */
describe('datele din cont', () => {
  const CONTURI = {
    ana: { first_name:'Ana', last_name:'Veche', email:'ana@example.com' },
    bogdan: { first_name:'Bogdan', last_name:'Nou', email:'bogdan@example.com' },
  };
  type Om = keyof typeof CONTURI;
  /** Serverul de conturi: cine are deja un loc și ale cui citiri nu mai ajung. */
  function conturi() {
    const stareConturi = { cuLoc:new Set<Om>(), picate:new Set<Om>(), refuzate:new Set<Om>(),
      asteapta:undefined as Promise<void> | undefined, citiri:0 };
    const cerute = vi.spyOn(member, 'memberRequest');
    /** Citirile date, sau toate de până acum, au ajuns în formular. */
    const sosite = (...care: number[]) => incheiate(...cerute.mock.results.filter((_, i) => !care.length || care.includes(i)).map((r) => r.value));
    server.use(rpcHandler('google_member', async ({ request }) => {
      const { p_token, p_action } = await request.json() as { p_token: Om; p_action: string };
      if (p_action !== 'read') return HttpResponse.json({});
      stareConturi.citiri++;
      // Ce știe serverul se ia la sosirea cererii, ca un răspuns întârziat să fie și vechi.
      const events = stareConturi.cuLoc.has(p_token) ? [{ edition:7, status:'registered', current:true }] : [];
      await stareConturi.asteapta;
      if (stareConturi.picate.has(p_token)) return HttpResponse.error();
      if (stareConturi.refuzate.has(p_token)) return HttpResponse.json({ message:'invalid_token' }, { status:400 });
      return HttpResponse.json({ user_id:p_token, goal:'', events, ...CONTURI[p_token] });
    }));
    return Object.assign(stareConturi, { sosite });
  }
  const conecteaza = (om: Om) => act(() => saveGoogleMember({ token:om, user_id:om }));
  const identitate = (loc: HTMLElement) => [camp(loc, 'prenume').value, camp(loc, 'nume').value, camp(loc, 'email').value];
  const ANA = ['Ana', 'Veche', 'ana@example.com'];
  const NIMIC = ['', '', ''];
  const areLoc = (loc: () => HTMLElement) => within(loc()).findByText(/Ai deja o înscriere la acest eveniment/);
  const completata = () => waitFor(() => expect(identitate(pagina())).toEqual(ANA));
  /** Restul câmpurilor, pe care contul nu le știe. */
  function scrieRestul(loc: HTMLElement) {
    scrie(loc, 'telefon', '069123456');
    scrieData(loc, '15.05.1994');
    fireEvent.click(camp(loc, 'acord'));
  }

  async function cuAna() {
    const stareServer = conturi();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    saveGoogleMember({ token:'ana', user_id:'ana' });
    randeaza();
    await completata();
    return stareServer;
  }

  it('locul luat în altă filă: câmpurile se golesc în amândouă formularele', async () => {
    const stareServer = await cuAna();
    scrie(pagina(), 'telefon', '069123456');
    stareServer.cuLoc.add('ana');
    deschideSauInchide();
    await areLoc(fereastra);
    await areLoc(pagina);
    for (const loc of [pagina(), fereastra()]) {
      expect(identitate(loc)).toEqual(NIMIC);
      expect(camp(loc, 'telefon').value).toBe('069123456');
    }
  });

  it.each([['formularul din pagină', pagina], ['fereastră', fereastra]])('%s: răspuns pierdut după o înscriere salvată: „Încearcă din nou” nu mai ține datele contului', async (_nume, loc) => {
    const stareServer = await cuAna();
    if (loc === fereastra) deschideSauInchide();
    await waitFor(() => expect(identitate(loc())).toEqual(ANA));
    scrieRestul(loc());
    formResponse({ networkError:true });
    trimite(loc());
    stareServer.cuLoc.add('ana');
    await reincearca(loc);
    await areLoc(loc);
    expect(identitate(loc())).toEqual(NIMIC);
    expect(camp(loc(), 'telefon').value).toBe('069123456');
    expect(dataScrisa(loc()).value).toBe('15.05.1994');
  });

  it.each([['citirea contului merge', false], ['citirea contului pică', true]])('răspuns pierdut fără loc, %s: datele contului rămân', async (_nume, pica) => {
    const stareServer = await cuAna();
    scrieRestul(pagina());
    formResponse({ networkError:true });
    trimite(pagina());
    if (pica) stareServer.picate.add('ana');
    const pana = stareServer.citiri;
    await reincearca(pagina);
    await waitFor(() => expect(stareServer.citiri).toBeGreaterThan(pana));
    await stareServer.sosite();
    expect(identitate(pagina())).toEqual(ANA);
  });

  it('alt cont: datele neatinse devin ale lui, ce a schimbat omul rămâne', async () => {
    await cuAna();
    deschideSauInchide();
    scrie(pagina(), 'prenume', 'Anișoara');
    conecteaza('bogdan');
    for (const loc of [pagina(), fereastra()]) {
      await waitFor(() => expect(identitate(loc)).toEqual(['Anișoara', 'Nou', 'bogdan@example.com']));
    }
  });

  it.each([['are deja un loc', 'cuLoc'], ['nu poate fi citit', 'picate']] as const)('alt cont care %s: datele primului dispar', async (_nume, cum) => {
    const stareServer = await cuAna();
    stareServer[cum].add('bogdan');
    const pana = stareServer.citiri;
    conecteaza('bogdan');
    await waitFor(() => expect(stareServer.citiri).toBeGreaterThan(pana));
    await stareServer.sosite();
    expect(identitate(pagina())).toEqual(NIMIC);
  });

  it('deconectare: datele contului dispar din amândouă, ce a scris omul rămâne', async () => {
    await cuAna();
    deschideSauInchide();
    scrie(pagina(), 'prenume', 'Anișoara');
    await act(() => signOutGoogle());
    for (const loc of [pagina(), fereastra()]) expect(identitate(loc)).toEqual(['Anișoara', '', '']);
  });

  it('deconectare cât formularul nu e pe ecran: la revenire datele contului nu mai sunt', async () => {
    await cuAna();
    scrieRestul(pagina());
    formResponse({ networkError:true });
    trimite(pagina());
    await within(pagina()).findByRole('button', { name:'Încearcă din nou' });
    await act(() => signOutGoogle());
    await reincearca(pagina);
    expect(identitate(pagina())).toEqual(NIMIC);
    expect(camp(pagina(), 'telefon').value).toBe('069123456');
  });

  const DECONECTAT = 'Te-am deconectat, scrie din nou datele.';

  it.each([['formularul din pagină', pagina], ['fereastră', fereastra]])('%s: sesiunea refuzată la reîncercare: datele contului pleacă cu o explicație', async (_nume, loc) => {
    const stareServer = await cuAna();
    if (loc === fereastra) deschideSauInchide();
    await waitFor(() => expect(identitate(loc())).toEqual(ANA));
    scrie(loc(), 'prenume', 'Anișoara');
    scrieRestul(loc());
    expect(screen.queryByText(DECONECTAT)).toBeNull();
    formResponse({ networkError:true });
    trimite(loc());
    stareServer.refuzate.add('ana');
    await reincearca(loc);

    expect(await within(loc()).findByText(DECONECTAT)).toBeTruthy();
    await waitFor(() => expect(showToast).toHaveBeenLastCalledWith('error', DECONECTAT));
    expect(showToast.mock.calls.filter(([, text]) => text === DECONECTAT)).toHaveLength(1);
    expect(identitate(loc())).toEqual(['Anișoara', '', '']);
    expect(camp(loc(), 'telefon').value).toBe('069123456');
    expect(dataScrisa(loc()).value).toBe('15.05.1994');

    // Intrat din nou, explicația nu mai are ce spune.
    stareServer.refuzate.clear();
    conecteaza('ana');
    await waitFor(() => expect(identitate(loc())).toEqual(['Anișoara', 'Veche', 'ana@example.com']));
    expect(screen.queryByText(DECONECTAT)).toBeNull();
  });

  it('explicația pleacă după ce omul scrie în câmpurile golite și nu mai revine', async () => {
    await cuAna();
    deschideSauInchide();
    scrie(pagina(), 'prenume', 'Anișoara');
    await act(() => signOutGoogle());
    const explicatii = () => screen.queryAllByText(DECONECTAT);
    expect(explicatii()).toHaveLength(2);

    // Un câmp rămas al omului nu ține loc de cele golite.
    scrie(pagina(), 'prenume', 'Ana');
    scrie(pagina(), 'nume', 'Rusu');
    expect(explicatii()).toHaveLength(2);
    scrie(fereastra(), 'email', 'a');
    expect(explicatii()).toHaveLength(0);
    scrie(fereastra(), 'email', '');
    expect(explicatii()).toHaveLength(0);
    expect(showToast.mock.calls.filter(([, text]) => text === DECONECTAT)).toHaveLength(1);
  });

  it('deconectare fără nimic din cont în formular: nicio explicație', async () => {
    await cuAna();
    for (const [nume, value] of [['prenume', 'Maria'], ['nume', 'Rusu'], ['email', 'maria@example.com']]) scrie(pagina(), nume, value);
    await act(() => signOutGoogle());
    expect(identitate(pagina())).toEqual(['Maria', 'Rusu', 'maria@example.com']);
    expect(screen.queryByText(DECONECTAT)).toBeNull();
  });

  it('o citire veche care răspunde târziu nu ascunde „Ai deja o înscriere” și nu umple câmpurile', async () => {
    const stareServer = conturi();
    const veche = deferred<void>();
    stareServer.asteapta = veche.promise;
    saveGoogleMember({ token:'ana', user_id:'ana' });
    randeaza();
    await waitFor(() => expect(stareServer.citiri).toBe(1));

    // Locul se ia între timp, iar fereastra citește din nou și primește răspuns prima.
    stareServer.asteapta = undefined;
    stareServer.cuLoc.add('ana');
    deschideSauInchide();
    await areLoc(fereastra);
    await areLoc(pagina);

    veche.resolve();
    await stareServer.sosite();
    for (const loc of [pagina(), fereastra()]) {
      expect(within(loc).queryByText(/Ai deja o înscriere la acest eveniment/)).not.toBeNull();
      expect(identitate(loc)).toEqual(NIMIC);
    }
  });

  it('o citire mai nouă care pică nu aruncă una veche care a reușit', async () => {
    const stareServer = conturi();
    const veche = deferred<void>();
    stareServer.asteapta = veche.promise;
    saveGoogleMember({ token:'ana', user_id:'ana' });
    randeaza();
    await waitFor(() => expect(stareServer.citiri).toBe(1));

    // Fereastra citește din nou, iar citirea ei pică prima.
    stareServer.asteapta = undefined;
    stareServer.picate.add('ana');
    deschideSauInchide();
    await waitFor(() => expect(stareServer.citiri).toBe(2));
    await stareServer.sosite(1);

    stareServer.picate.clear();
    veche.resolve();
    await completata();
    expect(identitate(fereastra())).toEqual(ANA);
  });

  it('fereastra închisă înaintea răspunsului ei nu aruncă citirea paginii', async () => {
    const stareServer = conturi();
    const prima = deferred<void>();
    stareServer.asteapta = prima.promise;
    saveGoogleMember({ token:'ana', user_id:'ana' });
    randeaza();
    await waitFor(() => expect(stareServer.citiri).toBe(1));
    stareServer.asteapta = new Promise(() => {});
    deschideSauInchide();
    await waitFor(() => expect(stareServer.citiri).toBe(2));
    deschideSauInchide();
    prima.resolve();
    await completata();
  });

  it('contul sosit târziu nu acoperă o valoare pusă fără eveniment', async () => {
    const stareServer = conturi();
    const citire = deferred<void>();
    stareServer.asteapta = citire.promise;
    saveGoogleMember({ token:'ana', user_id:'ana' });
    randeaza();
    camp(pagina(), 'prenume').value = 'Maria';
    citire.resolve();
    await waitFor(() => expect(camp(pagina(), 'nume').value).toBe('Veche'));
    expect(camp(pagina(), 'prenume').value).toBe('Maria');
  });
});
