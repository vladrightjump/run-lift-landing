import { cleanup, configure, fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RegistrationForm } from '../../src/features/inscriere/components/RegistrationForm';
import { RegistrationSection } from '../../src/features/inscriere/components/RegistrationSection';
import { useRegistration } from '../../src/features/inscriere/hooks/useRegistration';
import { SNAPSHOT_CONFIG } from '../../src/shared/content/eventConfig';
import { EventConfigProvider } from '../../src/shared/lib/useEventConfig';
import { formResponse } from '../support/publicForms';

/**
 * Ce a scris omul rămâne: după o trimitere eșuată, după închiderea ferestrei și la trecerea
 * dintr-un formular în celălalt. Se golește doar după o înscriere reușită, și stă numai în
 * memorie. Harnașamentul face ce face `Landing`: pagina mereu montată, fereastra vine și pleacă.
 */
vi.mock('../../src/shared/lib/memberAccess', () => ({
  googleClientId:'test', googleMembers:true, profilesEnabled:true,
}));

const inainte = new Date(SNAPSHOT_CONFIG.start + SNAPSHOT_CONFIG.tz).getTime() - 3 * 3_600_000;

const Formulare = ({ ocupate }: { ocupate: number }) => {
  const stats = { count:ocupate, participants:[], waitlist:0 };
  const reg = useRegistration({ stats, now:inainte, showToast:() => {} });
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
beforeEach(() => vi.stubGlobal('matchMedia', () => ({ matches:true, addEventListener() {}, removeEventListener() {} })));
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
    const picate = formResponse({ networkError:true });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    randeaza();
    completeaza(pagina());
    trimite(pagina());
    await reincearca(pagina);
    const reusite = formResponse();
    const buton = within(pagina()).getByRole('button', { name:'Trimite înscrierea' });
    fireEvent.click(buton);
    fireEvent.click(buton);
    await within(pagina()).findByRole('button', { name:'Înscrie altă persoană' });

    expect(picate.count).toBe(1);
    expect(reusite.count).toBe(1);
    const [prima, aDoua] = [picate.bodies[0], reusite.bodies[0]];
    expect(aDoua.data).toEqual(prima.data);
    expect(aDoua.hp).toBe('');
    expect(aDoua.elapsed as number).toBeGreaterThan(prima.elapsed as number);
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
