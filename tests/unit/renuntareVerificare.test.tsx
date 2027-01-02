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
 * Cine închide fereastra sau pleacă din pagină cât cutia de atins așteaptă a renunțat la trimitere:
 * cutia pleacă și nimic nu se mai trimite. Anti-bot-ul e cel adevărat; dublu e doar Cloudflare.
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

/** Widgetul care cere mereu o atingere: cutia stă în pagină până e atinsă sau până la `reset`. */
const widget = { loc: document.body as HTMLElement, opts: {} as Record<string, (token?: string) => unknown>, tokenuri: 0 };
const cutie = () => document.querySelector('[data-cutie]');
const turnstile = {
  render: (el: HTMLElement, opts: Record<string, unknown>) => {
    widget.loc = el;
    widget.opts = opts as typeof widget.opts;
    return 'w';
  },
  execute: () => {
    const noua = document.createElement('div');
    noua.dataset.cutie = '';
    widget.loc.replaceChildren(noua);
    widget.opts['before-interactive-callback']?.();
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

/** Adresele care au ajuns la server, în ordine. */
const adrese = (cereri: ReturnType<typeof formResponse>) => cereri.bodies.map((b) => (b.data as { email: string }).email);

const scrie = (loc: HTMLElement, eticheta: string, value: string) =>
  fireEvent.change(within(loc).getByLabelText(eticheta), { target: { value } });
const valoare = (loc: HTMLElement, eticheta: string) => within(loc).getByLabelText<HTMLInputElement>(eticheta).value;

beforeEach(() => {
  window.turnstile = turnstile;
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

    act(() => { inchide(); });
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

    act(() => { inchide(); });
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

    fireEvent.keyDown(document, { key: 'Escape' });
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

    fireEvent.keyDown(document, { key: 'Escape' });
    expect.soft(cutie()).toBeNull();
    await atinge();
    expect(coduri).toEqual([]);
    await screen.findByText('Nu am putut trimite codul. Cere unul nou mai jos.', undefined, { timeout: 5_000 });
  });

  it('o trimitere din pagină nu se pierde dacă fereastra e deschisă și închisă între timp', async () => {
    const cereri = formResponse();
    porneste();
    completeaza(pagina(), 'ana@example.com');
    apasa(pagina());
    await cereCutia();

    deschide();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(cutie()).not.toBeNull();
    await atinge();
    await inscrierea();
    expect(adrese(cereri)).toEqual(['ana@example.com']);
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
    const { unmount } = render(<Formular />);
    for (const [eticheta, value] of Object.entries(valori)) scrie(document.body, eticheta, value);
    const bifa = screen.queryByRole('checkbox', { name: /accept regulamentul/i });
    if (bifa) fireEvent.click(bifa);
    fireEvent.click(screen.getByRole('button', { name: buton }));
    await cereCutia();

    unmount();
    expect(cutie()).toBeNull();
    await atinge();
    expect(cereri.bodies).toEqual([]);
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
