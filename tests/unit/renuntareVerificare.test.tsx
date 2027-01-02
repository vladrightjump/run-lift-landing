import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { useCallback, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GiveawayForm } from '../../src/features/giveaway/components/GiveawayForm';
import { RegistrationOverlay } from '../../src/features/inscriere/components/RegistrationOverlay';
import { RegistrationSection } from '../../src/features/inscriere/components/RegistrationSection';
import { useRegistration } from '../../src/features/inscriere/hooks/useRegistration';
import { ComingSoon } from '../../src/features/landing/components/ComingSoon';
import { EventNotify } from '../../src/features/landing/components/EventNotify';
import { SNAPSHOT_CONFIG } from '../../src/shared/content/eventConfig';
import { HOMEPAGE_IMPLICIT } from '../../src/shared/lib/homepagePublic';
import { EventConfigProvider } from '../../src/shared/lib/useEventConfig';
import { functionHandler } from '../support/handlers';
import { formResponse } from '../support/publicForms';
import { server } from '../support/vitest.setup';
import { HttpResponse } from 'msw';

/**
 * Cine închide fereastra sau pleacă din pagină cât are cutia de atins în față a renunțat la
 * trimitere: cutia pleacă și nimic nu se mai trimite. O trimitere fără cutie merge până la capăt.
 * Anti-bot-ul e cel adevărat; dublu e doar Cloudflare.
 */
vi.hoisted(() => { vi.stubEnv('VITE_TURNSTILE_SITE_KEY', 'cheie-de-test'); });
vi.mock('../../src/shared/lib/monitoring', () => ({ logClientError: vi.fn(), setMonitoringEdition: vi.fn() }));
vi.mock('../../src/shared/lib/memberAccess', () => ({ googleClientId: 'test', googleMembers: true, profilesEnabled: true }));
vi.mock('../../src/shared/ui/GoogleLogin', () => ({ GoogleLogin: () => null }));
vi.mock('../../src/features/trial', () => ({ usePublicTrialStare: () => ({ config: null, gata: true, status: 'success' }), TrialTraining: () => null }));
vi.mock('../../src/features/antrenament/index', () => ({ CardAntrenament: () => null }));
const router = { state: { location: { pathname: '/', search: {} } }, navigate: async () => {}, history: { replace: () => {} } };
vi.mock('@tanstack/react-router', async (original) => ({
  ...await original<typeof import('@tanstack/react-router')>(),
  useRouter: () => router,
}));

/**
 * Widgetul cere o atingere imediat (`cuCutie`) sau lucrează pe nevăzute până îi spune testul ce
 * face. Cutia stă în pagină până e atinsă sau până la `reset`.
 */
const widget = { loc: document.body as HTMLElement, opts: {} as Record<string, (token?: string) => unknown>, tokenuri: 0, cereri: 0, cuCutie: true };
const cutie = () => document.querySelector('[data-cutie]');
const arataCutia = () => {
  const noua = document.createElement('div');
  noua.dataset.cutie = '';
  widget.loc.replaceChildren(noua);
  widget.opts['before-interactive-callback']?.();
};
const turnstile = {
  render: (el: HTMLElement, opts: Record<string, unknown>) => {
    widget.loc = el;
    widget.opts = opts as typeof widget.opts;
    return 'w';
  },
  execute: () => {
    widget.cereri += 1;
    if (widget.cuCutie) arataCutia();
  },
  reset: () => widget.loc.replaceChildren(),
};

const cereCutia = () => vi.waitFor(() => expect(cutie()).not.toBeNull(), { timeout: 3_000 });
/** Omul atinge cutia, dacă o mai are pe ecran; apoi trece destul cât o cerere să plece. */
const atinge = () => act(async () => {
  if (cutie()) {
    widget.loc.replaceChildren();
    widget.opts['after-interactive-callback']?.();
    widget.opts.callback(`tok-${++widget.tokenuri}`);
  }
  await new Promise((r) => setTimeout(r, 50));
});

/** A câta verificare a pornit, numărat de la începutul testului. */
const asteaptaVerificarea = (a: number) => vi.waitFor(() => expect(widget.cereri).toBe(a), { timeout: 3_000 });
/** Verificarea pe nevăzute trece; apoi trece destul cât o cerere să plece. */
const trece = () => act(async () => {
  widget.opts.callback(`tok-${++widget.tokenuri}`);
  await new Promise((r) => setTimeout(r, 50));
});
/** Cloudflare cere atingerea abia acum, la o verificare pornită pe nevăzute. */
const cereAtingere = () => act(async () => { arataCutia(); });

/** Adresele care au ajuns la server, în ordine. */
const adrese = (cereri: ReturnType<typeof formResponse>) => cereri.bodies.map((b) => (b.data as { email: string }).email);

const scrie = (loc: HTMLElement, eticheta: string, value: string) =>
  fireEvent.change(within(loc).getByLabelText(eticheta), { target: { value } });
const valoare = (loc: HTMLElement, eticheta: string) => within(loc).getByLabelText<HTMLInputElement>(eticheta).value;

beforeEach(() => {
  window.turnstile = turnstile;
  widget.cereri = 0;
  widget.cuCutie = true;
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); delete window.turnstile; });

describe('fereastra „Coming Soon”', () => {
  const toast = vi.fn();
  const dialog = () => screen.getByRole('dialog');
  const deschide = () => fireEvent.click(screen.getByRole('button', { name: /lansarea cursei/ }));
  const completeazaSiTrimite = (email: string) => {
    for (const [eticheta, value] of [['Nume', 'Popescu'], ['Prenume', 'Ana'], ['Email', email], ['Telefon', '069123456']]) {
      scrie(dialog(), eticheta, value);
    }
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Anunță-mă' }));
  };

  it.each([
    ['butonul de închidere', () => fireEvent.click(screen.getByRole('button', { name: 'Închide' }))],
    ['Escape', () => fireEvent.keyDown(window, { key: 'Escape' })],
    ['apăsarea pe fundal', () => fireEvent.click(document.querySelector('[data-css="cs-modal-overlay"]')!)],
  ])('închisă cu %s: cutia pleacă, nu se trimite nimic, iar la redeschidere pleacă datele noi', async (_cum, inchide) => {
    toast.mockClear();
    const cereri = formResponse();
    render(<ComingSoon showToast={toast} settings={{ ...HOMEPAGE_IMPLICIT, gata: true }} />);
    deschide();
    completeazaSiTrimite('gresit@example.com');
    await cereCutia();

    await act(async () => { inchide(); });
    expect.soft(cutie()).toBeNull();
    await atinge();
    expect.soft(cereri.bodies).toEqual([]);
    expect.soft(toast).not.toHaveBeenCalled();

    deschide();
    completeazaSiTrimite('corect@example.com');
    await cereCutia();
    await atinge();
    await screen.findByText('Te-am adăugat!');
    expect(adrese(cereri)).toEqual(['corect@example.com']);
  });

  const inchide = () => fireEvent.click(screen.getByRole('button', { name: 'Închide' }));
  const porneste = (email: string) => {
    toast.mockClear();
    widget.cuCutie = false;
    render(<ComingSoon showToast={toast} settings={{ ...HOMEPAGE_IMPLICIT, gata: true }} />);
    deschide();
    completeazaSiTrimite(email);
    return asteaptaVerificarea(1);
  };
  const reusit = () => expect(toast).toHaveBeenLastCalledWith('success', 'Gata! Verifică emailul pentru confirmare.');

  it('închisă fără cutie pe ecran: trimiterea pleacă și spune că a reușit', async () => {
    const cereri = formResponse();
    await porneste('ana@example.com');
    await act(async () => { inchide(); });
    await trece();
    await vi.waitFor(reusit);
    expect(adrese(cereri)).toEqual(['ana@example.com']);
  });

  it('închisă cât scriptul Cloudflare se încarcă: trimiterea pleacă după ce vine', async () => {
    const cereri = formResponse();
    delete window.turnstile;
    const scripturi: HTMLScriptElement[] = [];
    const adauga = document.head.appendChild.bind(document.head);
    vi.spyOn(document.head, 'appendChild').mockImplementation(<T extends Node>(nod: T): T => {
      if (!(nod instanceof HTMLScriptElement)) return adauga(nod) as T;
      scripturi.push(nod);
      return nod;
    });
    toast.mockClear();
    widget.cuCutie = false;
    render(<ComingSoon showToast={toast} settings={{ ...HOMEPAGE_IMPLICIT, gata: true }} />);
    deschide();
    completeazaSiTrimite('ana@example.com');
    await vi.waitFor(() => expect(scripturi).toHaveLength(1));

    await act(async () => { inchide(); });
    window.turnstile = turnstile;
    await act(async () => { scripturi[0].onload?.(new Event('load')); });
    await asteaptaVerificarea(1);
    await trece();
    await vi.waitFor(reusit);
    expect(adrese(cereri)).toEqual(['ana@example.com']);
  });

  it('cutia cerută după închidere nu apare, iar omul citește că nu s-a trimis', async () => {
    const cereri = formResponse();
    await porneste('ana@example.com');
    await act(async () => { inchide(); });
    await cereAtingere();
    expect(cutie()).toBeNull();
    await vi.waitFor(() => expect(toast).toHaveBeenLastCalledWith('error', 'Înscrierea nu a putut fi trimisă.'));
    expect(cereri.bodies).toEqual([]);

    // Nimic nu a rămas în așteptare: fereastra redeschisă trimite din nou.
    widget.cuCutie = true;
    deschide();
    completeazaSiTrimite('ana@example.com');
    await cereCutia();
    await atinge();
    await screen.findByText('Te-am adăugat!');
  });

  it('redeschisă până să ceară Cloudflare atingerea: cutia apare, că fereastra e acolo', async () => {
    const cereri = formResponse();
    await porneste('ana@example.com');
    await act(async () => { inchide(); });
    deschide();
    await cereAtingere();
    expect(cutie()).not.toBeNull();
    await atinge();
    await screen.findByText('Te-am adăugat!');
    expect(adrese(cereri)).toEqual(['ana@example.com']);
  });

  it.each(['verificarea', 'cererea la server'])('închisă și redeschisă cât durează %s: arată că trimite, apoi cum s-a încheiat', async (ce) => {
    const adreseServer: string[] = [];
    let raspunde!: () => void;
    const poarta = new Promise<void>((r) => { raspunde = r; });
    server.use(functionHandler('submit-form', async ({ request }) => {
      adreseServer.push((await request.json() as { data: { email: string } }).data.email);
      await poarta;
      return HttpResponse.json({ ok: true });
    }));
    await porneste('ana@example.com');
    if (ce === 'cererea la server') {
      await trece();
      await vi.waitFor(() => expect(adreseServer).toHaveLength(1));
    }

    await act(async () => { inchide(); });
    deschide();
    expect(within(dialog()).getByRole<HTMLButtonElement>('button', { name: 'Se trimite…' }).disabled).toBe(true);
    expect(valoare(dialog(), 'Email')).toBe('ana@example.com');

    if (ce === 'verificarea') await trece();
    raspunde();
    await screen.findByText('Te-am adăugat!');
    expect(adreseServer).toEqual(['ana@example.com']);
  });

  const CAMPURI = ['Nume', 'Prenume', 'Email', 'Telefon'];
  const camp = (eticheta: string) => within(dialog()).getByLabelText<HTMLInputElement>(eticheta);
  const scrise = () => CAMPURI.map((eticheta) => camp(eticheta).value);
  const completate = (email: string) => ['Popescu', 'Ana', email, '069123456'];

  it.each(['rămasă deschisă', 'închisă și redeschisă'])('cât trimite, %s: câmpurile se citesc, dar nu se schimbă', async (cum) => {
    formResponse();
    await porneste('ana@example.com');
    if (cum === 'închisă și redeschisă') {
      await act(async () => { inchide(); });
      deschide();
    }
    // `readOnly`, nu `disabled`: câmpul rămâne în ordinea de tab și focusul nu se pierde.
    camp('Email').focus();
    for (const eticheta of CAMPURI) {
      expect.soft(camp(eticheta).readOnly, eticheta).toBe(true);
      expect.soft(camp(eticheta).disabled, eticheta).toBe(false);
    }
    expect(scrise()).toEqual(completate('ana@example.com'));

    await act(async () => { widget.opts['error-callback'](); });
    await vi.waitFor(() => expect(toast).toHaveBeenLastCalledWith('error', expect.any(String)));
    for (const eticheta of CAMPURI) expect.soft(camp(eticheta).readOnly, eticheta).toBe(false);
    expect(document.activeElement).toBe(camp('Email'));
  });

  it.each([
    ['verificarea nu trece', async () => { await act(async () => { widget.opts['error-callback'](); }); }],
    ['serverul refuză', async () => {
      server.use(functionHandler('submit-form', () => HttpResponse.json({ error: 'unavailable' }, { status: 500 })));
      await trece();
    }],
    ['Cloudflare cere atingerea după închidere', cereAtingere],
  ])('trimitere picată cu fereastra închisă (%s): redeschisă, păstrează ce era scris', async (_cum, pica) => {
    formResponse();
    await porneste('ana@example.com');
    await act(async () => { inchide(); });
    await pica();
    await vi.waitFor(() => expect(toast).toHaveBeenLastCalledWith('error', expect.any(String)));

    // Și a doua oară: rămâne până pleacă, nu doar la prima redeschidere.
    deschide();
    await act(async () => { inchide(); });
    deschide();
    expect(scrise()).toEqual(completate('ana@example.com'));

    // Reluarea pleacă cu ce e în câmpuri, iar după reușită fereastra se deschide goală.
    const cereri = formResponse();
    widget.cuCutie = true;
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Anunță-mă' }));
    await cereCutia();
    await atinge();
    await screen.findByText('Te-am adăugat!');
    expect(adrese(cereri)).toEqual(['ana@example.com']);
    // Ecranul de succes are două butoane „Închide”.
    await act(async () => { fireEvent.keyDown(window, { key: 'Escape' }); });
    deschide();
    expect(scrise()).toEqual(['', '', '', '']);
  });

  it('un refuz văzut cu fereastra deschisă nu schimbă redeschiderea: formular gol', async () => {
    formResponse();
    await porneste('ana@example.com');
    await act(async () => { widget.opts['error-callback'](); });
    await vi.waitFor(() => expect(toast).toHaveBeenLastCalledWith('error', expect.any(String)));
    await act(async () => { inchide(); });
    deschide();
    expect(scrise()).toEqual(['', '', '', '']);
  });
});

describe('fereastra de înscriere', () => {
  const showToast = vi.fn();
  const inainte = new Date(SNAPSHOT_CONFIG.start + SNAPSHOT_CONFIG.tz).getTime() - 3 * 3_600_000;
  const stats = { count: 0, participants: [], waitlist: 0 };

  const Landing = () => {
    const reg = useRegistration({ stats, now: inainte, showToast });
    const [deschisa, setDeschisa] = useState(false);
    const inchide = useCallback(() => setDeschisa(false), []);
    return <>
      <button type="button" onClick={() => setDeschisa(true)}>Fereastra</button>
      <RegistrationSection reg={reg} stats={stats} />
      {deschisa && <RegistrationOverlay reg={reg} stats={stats} onClose={inchide} />}
    </>;
  };

  const pagina = () => document.querySelector<HTMLElement>('#inscriere')!;
  const fereastra = () => screen.getByRole('dialog', { name: 'Înscriere' });
  const porneste = () => {
    showToast.mockClear();
    render(<EventConfigProvider override={SNAPSHOT_CONFIG}><Landing /></EventConfigProvider>);
  };
  const deschide = () => fireEvent.click(screen.getByRole('button', { name: 'Fereastra' }));
  const completeaza = (loc: HTMLElement, email: string) => {
    scrie(loc, 'Nume *', 'Popescu');
    scrie(loc, 'Prenume *', 'Ana');
    scrie(loc, 'Telefon *', '069123456');
    scrie(loc, 'Email *', email);
    fireEvent.change(loc.querySelector('[data-camp="dataNasterii"]')!, { target: { value: '20.05.1994' } });
    const acord = within(loc).getByRole<HTMLInputElement>('checkbox', { name: /apt din punct de vedere medical/ });
    if (!acord.checked) fireEvent.click(acord);
  };
  const apasa = (loc: HTMLElement) => fireEvent.click(within(loc).getByRole('button', { name: 'Trimite înscrierea' }));

  /** Testul nu se termină cu o înscriere pe drum: anunțul ei ar cădea în cel de după. */
  const inscrierea = () => vi.waitFor(
    () => expect(showToast).toHaveBeenLastCalledWith('success', 'Înscrierea a fost trimisă!'), { timeout: 3_000 });

  it.each([
    ['butonul de închidere', () => fireEvent.click(within(fereastra()).getByRole('button', { name: 'Închide' }))],
    ['Escape', () => fireEvent.keyDown(document, { key: 'Escape' })],
    ['apăsarea pe fundal', () => fireEvent.mouseDown(fereastra().firstElementChild!)],
    ['butonul „înapoi” al browserului', () => fireEvent.popState(window)],
  ])('închisă cu %s: cutia pleacă, nu se trimite nimic, iar formularul rămâne completat', async (_cum, inchide) => {
    const cereri = formResponse();
    porneste();
    deschide();
    completeaza(fereastra(), 'gresit@example.com');
    apasa(fereastra());
    await cereCutia();

    await act(async () => { inchide(); });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect.soft(cutie()).toBeNull();
    await atinge();
    expect.soft(cereri.bodies).toEqual([]);

    await vi.waitFor(() => expect(valoare(pagina(), 'Email *')).toBe('gresit@example.com'));
    expect(showToast).not.toHaveBeenCalled();
    deschide();
    scrie(fereastra(), 'Email *', 'corect@example.com');
    apasa(fereastra());
    await cereCutia();
    await atinge();
    await inscrierea();
    expect(adrese(cereri)).toEqual(['corect@example.com']);
  });

  it('închisă la a doua verificare, cea pentru lista de așteptare: nu mai intră pe listă', async () => {
    const moduri: string[] = [];
    server.use(functionHandler('submit-form', async ({ request }) => {
      moduri.push((await request.json() as { mode: string }).mode);
      return HttpResponse.json({ message: 'event_full' }, { status: 400 });
    }));
    porneste();
    deschide();
    completeaza(fereastra(), 'ana@example.com');
    apasa(fereastra());
    await cereCutia();
    await atinge();
    await vi.waitFor(() => expect(moduri).toEqual(['registration']));
    await cereCutia();

    await act(async () => { fireEvent.keyDown(document, { key: 'Escape' }); });
    expect.soft(cutie()).toBeNull();
    await atinge();
    expect(moduri).toEqual(['registration']);
    await vi.waitFor(() => expect(within(pagina()).queryByRole('button', { name: 'Trimite înscrierea' })).not.toBeNull());
  });

  it('închisă cât codul pentru cont așteaptă cutia: codul nu mai pleacă, iar pagina spune asta', async () => {
    const inscrieri = formResponse();
    const coduri: unknown[] = [];
    server.use(functionHandler('member-login', async ({ request }) => {
      coduri.push(await request.json());
      return HttpResponse.json({ sent: true });
    }));
    porneste();
    deschide();
    completeaza(fereastra(), 'ana@example.com');
    fireEvent.click(within(fereastra()).getByRole('checkbox', { name: /Creează-mi și un cont/ }));
    apasa(fereastra());
    await cereCutia();
    await atinge();
    await vi.waitFor(() => expect(inscrieri.bodies).toHaveLength(1));
    await cereCutia();

    await act(async () => { fireEvent.keyDown(document, { key: 'Escape' }); });
    expect.soft(cutie()).toBeNull();
    await atinge();
    expect(coduri).toEqual([]);
    await screen.findByText('Nu am putut trimite codul. Cere unul nou mai jos.', undefined, { timeout: 5_000 });
  });

  it('închisă cât „Retrimite codul” așteaptă cutia: cutia pleacă și codul nu mai pleacă', async () => {
    formResponse();
    let coduri = 0;
    server.use(functionHandler('member-login', () => {
      coduri += 1;
      // Primul cod nu pleacă, deci „Retrimite codul” e apăsabil imediat.
      return HttpResponse.json({ error: 'unavailable' }, { status: 500 });
    }));
    porneste();
    deschide();
    completeaza(fereastra(), 'ana@example.com');
    fireEvent.click(within(fereastra()).getByRole('checkbox', { name: /Creează-mi și un cont/ }));
    apasa(fereastra());
    await cereCutia();
    await atinge();
    await cereCutia();
    await atinge();
    const retrimite = await within(fereastra()).findByRole('button', { name: 'Retrimite codul' }, { timeout: 5_000 });
    fireEvent.click(retrimite);
    await cereCutia();

    await act(async () => { fireEvent.keyDown(document, { key: 'Escape' }); });
    expect(cutie()).toBeNull();
    await atinge();
    expect(coduri).toBe(1);
  });

  it('o trimitere din pagină nu se pierde dacă fereastra e deschisă și închisă între timp', async () => {
    const cereri = formResponse();
    porneste();
    completeaza(pagina(), 'ana@example.com');
    apasa(pagina());
    await cereCutia();

    deschide();
    await act(async () => { fireEvent.keyDown(document, { key: 'Escape' }); });
    expect(cutie()).not.toBeNull();
    await atinge();
    await inscrierea();
    expect(adrese(cereri)).toEqual(['ana@example.com']);
  });

  const inchide = () => act(async () => { fireEvent.keyDown(document, { key: 'Escape' }); });
  /** Ce ajunge la server, ca „mod" sau „cod". */
  const inregistreaza = (plin = false) => {
    const primite: string[] = [];
    server.use(
      functionHandler('submit-form', async ({ request }) => {
        const { mode } = await request.json() as { mode: string };
        primite.push(mode);
        return plin && mode === 'registration'
          ? HttpResponse.json({ message: 'event_full' }, { status: 400 })
          : HttpResponse.json({ ok: true });
      }),
      functionHandler('member-login', () => {
        primite.push('cod');
        return HttpResponse.json({ sent: true });
      }),
    );
    return primite;
  };

  it('închisă fără cutie pe ecran: înscrierea pleacă și spune că a reușit', async () => {
    const primite = inregistreaza();
    widget.cuCutie = false;
    porneste();
    deschide();
    completeaza(fereastra(), 'ana@example.com');
    apasa(fereastra());
    await asteaptaVerificarea(1);
    await inchide();
    await trece();
    await inscrierea();
    expect(primite).toEqual(['registration']);
  });

  it('închisă fără cutie după o înscriere reușită: codul pentru cont tot pleacă', async () => {
    const primite = inregistreaza();
    widget.cuCutie = false;
    porneste();
    deschide();
    completeaza(fereastra(), 'ana@example.com');
    fireEvent.click(within(fereastra()).getByRole('checkbox', { name: /Creează-mi și un cont/ }));
    apasa(fereastra());
    await asteaptaVerificarea(1);
    await trece();
    await asteaptaVerificarea(2);
    await inchide();
    await trece();
    await vi.waitFor(() => expect(primite).toEqual(['registration', 'cod']));
    await inscrierea();
  });

  it('trimisă din pagină: închiderea ferestrei nu oprește nici verificarea pentru lista de așteptare', async () => {
    const primite = inregistreaza(true);
    porneste();
    completeaza(pagina(), 'ana@example.com');
    apasa(pagina());
    await cereCutia();
    deschide();
    await atinge();
    await vi.waitFor(() => expect(primite).toEqual(['registration']));
    await cereCutia();

    await inchide();
    expect(cutie()).not.toBeNull();
    await atinge();
    await vi.waitFor(() => expect(primite).toEqual(['registration', 'waitlist']));
    await vi.waitFor(() => expect(showToast).toHaveBeenLastCalledWith('success', 'Ai fost adăugat pe lista de așteptare!'));
  });

  it('cutia cerută după închidere nu apare, iar pagina spune că nu s-a trimis', async () => {
    const primite = inregistreaza();
    widget.cuCutie = false;
    porneste();
    deschide();
    completeaza(fereastra(), 'ana@example.com');
    apasa(fereastra());
    await asteaptaVerificarea(1);
    await inchide();
    await cereAtingere();
    expect(cutie()).toBeNull();

    await vi.waitFor(
      () => expect(showToast).toHaveBeenLastCalledWith('error', 'Înscrierea nu a putut fi trimisă.'), { timeout: 3_000 });
    expect(await within(pagina()).findByText('Înscrierea nu a putut fi trimisă.')).toBeTruthy();
    expect(primite).toEqual([]);
    fireEvent.click(within(pagina()).getByRole('button', { name: 'Încearcă din nou' }));
    expect(valoare(pagina(), 'Email *')).toBe('ana@example.com');
  });
});

describe.each([
  ['„anunță-mă” din pagină', () => <EventNotify />, { Prenume: 'Ana', Email: 'ana@example.com' }, /Anunță-mă/],
  [
    'giveaway',
    () => <GiveawayForm sfarsit={null} onInchis={() => {}} />,
    { 'Nume și prenume': 'Ana Popescu', Telefon: '069123456', Email: 'ana@example.com', Instagram: '@ana.run' },
    /Intră în giveaway/,
  ],
])('plecarea din %s cât cutia așteaptă', (_nume, Formular, valori, buton) => {
  it('cutia pleacă odată cu formularul și nu se trimite nimic', async () => {
    const cereri = formResponse();
    // Ca în pagină: formularul stă într-un loc care pleacă odată cu ea.
    const { unmount } = render(<div><Formular /></div>);
    for (const [eticheta, value] of Object.entries(valori)) scrie(document.body, eticheta, value);
    const bifa = screen.queryByRole('checkbox', { name: /accept regulamentul/i });
    if (bifa) fireEvent.click(bifa);
    fireEvent.click(screen.getByRole('button', { name: buton }));
    await cereCutia();

    await act(async () => { unmount(); });
    expect(cutie()).toBeNull();
    await atinge();
    expect(cereri.bodies).toEqual([]);
  });

  // Fără cutie verificarea nu mai e abandonată; cererea o oprește formularul când dispare, ca pe site.
  it('fără cutie pe ecran, plecarea nu abandonează verificarea', async () => {
    const cereri = formResponse();
    const reset = vi.spyOn(turnstile, 'reset');
    widget.cuCutie = false;
    const { unmount } = render(<div><Formular /></div>);
    for (const [eticheta, value] of Object.entries(valori)) scrie(document.body, eticheta, value);
    const bifa = screen.queryByRole('checkbox', { name: /accept regulamentul/i });
    if (bifa) fireEvent.click(bifa);
    fireEvent.click(screen.getByRole('button', { name: buton }));
    await asteaptaVerificarea(1);
    reset.mockClear(); // cel de dinaintea fiecărei verificări noi

    await act(async () => { unmount(); });
    expect(reset).not.toHaveBeenCalled();
    await trece();
    expect(cereri.bodies).toEqual([]);
    reset.mockRestore();
  });
});

describe('„anunță-mă” din pagină cât trimite', () => {
  it('câmpurile se citesc, dar nu se schimbă', async () => {
    formResponse();
    widget.cuCutie = false;
    render(<EventNotify />);
    scrie(document.body, 'Prenume', 'Ana');
    scrie(document.body, 'Email', 'ana@example.com');
    fireEvent.click(screen.getByRole('button', { name: /Anunță-mă/ }));
    await asteaptaVerificarea(1);
    for (const eticheta of ['Prenume', 'Email']) {
      expect.soft(screen.getByLabelText<HTMLInputElement>(eticheta).readOnly, eticheta).toBe(true);
    }
    await trece();
    await screen.findByText('Mai e un pas: confirmă adresa din emailul pe care ți l-am trimis.');
  });
});

describe('cutia neatinsă până la capătul lui Cloudflare', () => {
  it('se închide singură, spune că verificarea n-a trecut, iar formularul merge din nou', async () => {
    const cereri = formResponse();
    render(<EventNotify />);
    scrie(document.body, 'Prenume', 'Ana');
    scrie(document.body, 'Email', 'ana@example.com');
    fireEvent.click(screen.getByRole('button', { name: /Anunță-mă/ }));
    await cereCutia();

    // Ordinea văzută la widgetul real, cu cheia de test: întâi termenul, apoi dispare cutia.
    act(() => {
      widget.opts['timeout-callback']?.();
      widget.loc.replaceChildren();
      widget.opts['after-interactive-callback']?.();
    });
    expect((await screen.findByRole('alert')).textContent).toBe('Verificarea anti-bot nu a trecut. Încearcă din nou.');
    expect(cereri.bodies).toEqual([]);

    fireEvent.click(screen.getByRole('button', { name: /Anunță-mă/ }));
    await cereCutia();
    await atinge();
    await screen.findByText('Mai e un pas: confirmă adresa din emailul pe care ți l-am trimis.');
    expect(adrese(cereri)).toEqual(['ana@example.com']);
  });
});
