import { act, cleanup, configure, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { HttpResponse } from 'msw';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RegistrationForm } from '../../src/features/inscriere/components/RegistrationForm';
import { RegistrationSection } from '../../src/features/inscriere/components/RegistrationSection';
import { useRegistration } from '../../src/features/inscriere/hooks/useRegistration';
import { SNAPSHOT_CONFIG } from '../../src/shared/content/eventConfig';
import { saveGoogleMember } from '../../src/shared/lib/googleMember';
import { EventConfigProvider } from '../../src/shared/lib/useEventConfig';
import { rpcHandler } from '../support/handlers';
import { formResponse } from '../support/publicForms';
import { server } from '../support/vitest.setup';

/**
 * Landing-ul ține două formulare pe același `useRegistration`: cel din pagină și cel din
 * fereastră. Harnașamentul face ce face `Landing`: pagina e mereu montată, fereastra vine
 * și pleacă. Steagurile de cont sunt cele din producție.
 */
vi.mock('../../src/shared/lib/memberAccess', () => ({
  googleClientId:'test', googleMembers:true, profilesEnabled:true,
}));

const inainte = new Date(SNAPSHOT_CONFIG.start + SNAPSHOT_CONFIG.tz).getTime() - 3 * 3_600_000;
const stats = { count:0, participants:[], waitlist:0 };

const Formulare = () => {
  const reg = useRegistration({ stats, now:inainte, showToast:() => {} });
  const [deschisa, setDeschisa] = useState(false);
  return <>
    <button type="button" onClick={() => setDeschisa(!deschisa)}>Fereastra</button>
    <RegistrationSection reg={reg} stats={stats} />
    {deschisa && <div data-testid="fereastra"><RegistrationForm reg={reg} stats={stats} autoFocus /></div>}
  </>;
};
const randeaza = () => render(<EventConfigProvider override={SNAPSHOT_CONFIG}><Formulare /></EventConfigProvider>);

const deschideSauInchide = () => fireEvent.click(screen.getByRole('button', { name:'Fereastra' }));
const deschideSiInchide = () => { deschideSauInchide(); deschideSauInchide(); };

const pagina = () => document.querySelector<HTMLElement>('#inscriere')!;
const fereastra = () => screen.getByTestId('fereastra');
const camp = (loc: HTMLElement, nume: string) => loc.querySelector<HTMLInputElement>(`input[name="${nume}"]`)!;
const valori = (loc: HTMLElement) => ['prenume', 'nume', 'email'].map((n) => camp(loc, n).value);
const trimiteButon = (loc: HTMLElement) => within(loc).getByRole('button', { name:'Trimite înscrierea' });

function completeaza(loc: HTMLElement) {
  const scrie = (nume: string, value: string) => fireEvent.change(camp(loc, nume), { target:{ value } });
  scrie('nume', 'Popescu');
  scrie('prenume', 'Ana');
  scrie('telefon', '069123456');
  scrie('email', 'ana@example.com');
  fireEvent.change(within(loc).getByLabelText('Data nașterii, în format zi punct lună punct an'), { target:{ value:'15.05.1994' } });
  fireEvent.click(camp(loc, 'acord'));
}

/** Confirmarea din `loc`, apoi „Înscrie altă persoană". */
async function inscrieAltcineva(loc: () => HTMLElement) {
  fireEvent.click(await within(loc()).findByRole('button', { name:'Înscrie altă persoană' }));
}

function contConectat() {
  server.use(rpcHandler('google_member', () => HttpResponse.json(
    { user_id:'ana', first_name:'Ana', last_name:'Veche', email:'ana@example.com', goal:'' })));
  act(() => saveGoogleMember({ token:'sesiune', user_id:'ana' }));
}
const DIN_CONT = ['Ana', 'Veche', 'ana@example.com'];
const GOL = ['', '', ''];

// Formularul ține starea „se trimite” cel puțin 700 ms.
configure({ asyncUtilTimeout:3_000 });
beforeEach(() => vi.stubGlobal('matchMedia', () => ({ matches:true, addEventListener() {}, removeEventListener() {} })));
afterEach(() => { cleanup(); localStorage.clear(); vi.unstubAllGlobals(); });

describe('formularul din pagină, după ce fereastra a fost deschisă și închisă', () => {
  it('duce focusul pe primul câmp greșit al lui', () => {
    randeaza();
    deschideSiInchide();
    fireEvent.click(trimiteButon(pagina()));
    expect(document.activeElement).toBe(camp(pagina(), 'nume'));
  });

  it('primește datele contului conectat după aceea', async () => {
    randeaza();
    deschideSiInchide();
    contConectat();
    await waitFor(() => expect(valori(pagina())).toEqual(DIN_CONT));
  });

  it('revine gol după „Înscrie altă persoană"', async () => {
    const inscrieri = formResponse();
    randeaza();
    deschideSiInchide();
    completeaza(pagina());
    fireEvent.click(trimiteButon(pagina()));
    await inscrieAltcineva(pagina);
    expect(valori(pagina())).toEqual(GOL);
    expect(camp(pagina(), 'dataNasterii').value).toBe('');
    expect(camp(pagina(), 'acord').checked).toBe(false);
    expect(inscrieri.count).toBe(1);
  });
});

describe('cât fereastra e deschisă', () => {
  it('formularul ei primește focusul: la deschidere și pe primul câmp greșit', () => {
    randeaza();
    deschideSauInchide();
    expect(document.activeElement).toBe(camp(fereastra(), 'nume'));
    camp(fereastra(), 'nume').blur();
    fireEvent.click(trimiteButon(fereastra()));
    expect(document.activeElement).toBe(camp(fereastra(), 'nume'));
    fireEvent.input(camp(fereastra(), 'nume'), { target:{ value:'Popescu' } });
    fireEvent.click(trimiteButon(fereastra()));
    expect(document.activeElement).toBe(camp(fereastra(), 'prenume'));
  });

  it('fiecare formular primește datele contului', async () => {
    randeaza();
    deschideSauInchide();
    contConectat();
    await waitFor(() => expect(valori(fereastra())).toEqual(DIN_CONT));
    await waitFor(() => expect(valori(pagina())).toEqual(DIN_CONT));
  });

  it('formularul ei revine gol după „Înscrie altă persoană"', async () => {
    formResponse();
    randeaza();
    deschideSauInchide();
    completeaza(fereastra());
    fireEvent.click(trimiteButon(fereastra()));
    await inscrieAltcineva(fereastra);
    expect(valori(fereastra())).toEqual(GOL);
    expect(camp(fereastra(), 'dataNasterii').value).toBe('');
  });

  it('după o înscriere din ea, amândouă formularele revin cu datele contului', async () => {
    formResponse();
    randeaza();
    contConectat();
    deschideSauInchide();
    await waitFor(() => expect(valori(fereastra())).toEqual(DIN_CONT));
    completeaza(fereastra());
    fireEvent.click(trimiteButon(fereastra()));
    await inscrieAltcineva(fereastra);
    await waitFor(() => expect(valori(fereastra())).toEqual(DIN_CONT));
    deschideSauInchide();
    expect(valori(pagina())).toEqual(DIN_CONT);
  });
});

describe('trimiterea din oricare formular', () => {
  it('pleacă o singură dată, cu aceleași date', async () => {
    const inscrieri = formResponse();
    randeaza();
    const trimiteDeDouaOri = (loc: () => HTMLElement) => {
      completeaza(loc());
      const buton = trimiteButon(loc());
      act(() => { buton.click(); buton.click(); });
    };

    deschideSiInchide();
    trimiteDeDouaOri(pagina);
    await inscrieAltcineva(pagina);
    deschideSauInchide();
    trimiteDeDouaOri(fereastra);
    await inscrieAltcineva(fereastra);

    const plic = { mode:'registration', hp:'', data:{
      nume:'Ana Popescu', telefon:'069123456', email:'ana@example.com', dataNasterii:'1994-05-15',
    } };
    expect(inscrieri.count).toBe(2);
    expect(inscrieri.bodies[0]).toMatchObject(plic);
    expect(inscrieri.bodies[1]).toMatchObject(plic);
    expect(inscrieri.bodies[1].data).toEqual(inscrieri.bodies[0].data);
  });
});
