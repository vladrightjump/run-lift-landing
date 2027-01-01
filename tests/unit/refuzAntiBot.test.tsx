import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { useState, useSyncExternalStore } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RegistrationForm } from '../../src/features/inscriere/components/RegistrationForm';
import { RegistrationSection } from '../../src/features/inscriere/components/RegistrationSection';
import { useRegistration } from '../../src/features/inscriere/hooks/useRegistration';
import { SNAPSHOT_CONFIG } from '../../src/shared/content/eventConfig';
import { EventConfigProvider } from '../../src/shared/lib/useEventConfig';
import { formResponse } from '../support/publicForms';
import { functionHandler } from '../support/handlers';
import { server } from '../support/vitest.setup';
import { HttpResponse } from 'msw';

/**
 * Ce citește cine e oprit de verificarea anti-bot. Anti-bot-ul e cel adevărat (`useAntiBot`,
 * `getTurnstileToken`); dublu e doar Cloudflare: scriptul refuzat sau care atârnă și widgetul.
 */
vi.hoisted(() => { vi.stubEnv('VITE_TURNSTILE_SITE_KEY', 'cheie-de-test'); });
vi.mock('../../src/shared/lib/monitoring', () => ({ logClientError: vi.fn(), setMonitoringEdition: vi.fn() }));

const FARA_LEGATURA = 'Înscrierea nu a putut fi trimisă. Verifică conexiunea la internet și încearcă din nou.';
const NEINCARCAT = 'Verificarea anti-bot nu s-a putut încărca. Verifică conexiunea sau dezactivează blocantul de reclame, apoi încearcă din nou.';
const INCA_O_DATA = 'Verificarea anti-bot nu a trecut. Încearcă din nou.';
const CU_REINCARCARE = 'Verificarea anti-bot nu a trecut. Reîncarcă pagina și încearcă din nou.';

/** Widgetul: dă câte un token nou la fiecare cerere sau pică provocarea. */
const widget = { opts: {} as Record<string, (token?: string) => unknown>, pica: false, tokenuri: 0 };
const turnstile = {
  render: (_el: HTMLElement, opts: Record<string, unknown>) => { widget.opts = opts as typeof widget.opts; return 'w'; },
  reset: () => {},
  execute: () => queueMicrotask(() => widget.pica ? widget.opts['error-callback']() : widget.opts.callback(`tok-${++widget.tokenuri}`)),
};
const incarcat = () => { window.turnstile = turnstile; };

/** jsdom nu aduce scripturile: „refuzat” dă `onerror`, altfel cererea atârnă. */
const script = (cum: 'refuzat' | 'atârnă') => {
  delete window.turnstile;
  const adauga = document.head.appendChild.bind(document.head);
  vi.spyOn(document.head, 'appendChild').mockImplementation(<T extends Node>(nod: T): T => {
    adauga(nod);
    if (cum === 'refuzat' && nod instanceof HTMLScriptElement) queueMicrotask(() => nod.onerror?.(new Event('error')));
    return nod;
  });
};
const faraInternet = () => { vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false); };

const showToast = vi.fn();
const inainte = new Date(SNAPSHOT_CONFIG.start + SNAPSHOT_CONFIG.tz).getTime() - 3 * 3_600_000;

type Suprafata = typeof RegistrationSection | typeof RegistrationForm;
const Ecran = ({ Suprafata }: { Suprafata: Suprafata }) => {
  const stats = { count: 0, participants: [], waitlist: 0 };
  const reg = useRegistration({ stats, now: inainte, showToast });
  return <Suprafata reg={reg} stats={stats} />;
};
const cuConfig = (copii: React.ReactNode) => render(<EventConfigProvider override={SNAPSHOT_CONFIG}>{copii}</EventConfigProvider>);
const randeaza = (Suprafata: Suprafata) => cuConfig(<Ecran Suprafata={Suprafata} />);

const camp = (eticheta: string, loc: HTMLElement = document.body) => within(loc).getByLabelText<HTMLInputElement>(eticheta);
const completeaza = (loc: HTMLElement = document.body) => {
  fireEvent.change(camp('Nume *', loc), { target: { value: 'Popescu' } });
  fireEvent.change(camp('Prenume *', loc), { target: { value: 'Ana' } });
  fireEvent.change(camp('Telefon *', loc), { target: { value: '069123456' } });
  fireEvent.change(camp('Email *', loc), { target: { value: 'ana@example.com' } });
  fireEvent.change(loc.querySelector('[data-camp="dataNasterii"]')!, { target: { value: '20.05.1994' } });
  fireEvent.click(within(loc).getByRole('checkbox', { name: /apt din punct de vedere medical/ }));
};
const apasaTrimite = (loc: HTMLElement = document.body) => fireEvent.click(within(loc).getByRole('button', { name: 'Trimite înscrierea' }));
const trimite = () => { completeaza(); apasaTrimite(); };
const panoulDeEsec = () => screen.findByText('Ceva n-a mers', undefined, { timeout: 5_000 });

const citeste = (text: string) => {
  expect.soft(screen.queryByText(text)).not.toBeNull();
  for (const altul of [FARA_LEGATURA, NEINCARCAT, INCA_O_DATA, CU_REINCARCARE]) {
    if (altul !== text) expect.soft(screen.queryByText(altul)).toBeNull();
  }
  expect.soft(showToast).toHaveBeenLastCalledWith('error', text);
  expect.soft(screen.queryByRole('button', { name: 'Încearcă din nou' })).not.toBeNull();
};

beforeEach(() => {
  showToast.mockClear();
  widget.pica = false;
  incarcat();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); delete window.turnstile; });

describe.each([
  ['pagina', RegistrationSection],
  ['fereastra', RegistrationForm],
])('verificarea anti-bot oprită în browser, %s', (_nume, Suprafata) => {
  /** Trece cele 10 s de așteptare a scriptului și minimul de „se trimite”. */
  const asteaptaTermenul = () => act(() => vi.advanceTimersByTimeAsync(11_000));

  it('scriptul neîncărcat cu internet: blocantul și conexiunea, în aceeași frază', async () => {
    script('refuzat');
    randeaza(Suprafata);
    trimite();
    await panoulDeEsec();
    citeste(NEINCARCAT);
  });

  it('fără internet: conexiunea, nu blocantul', async () => {
    script('refuzat');
    faraInternet();
    randeaza(Suprafata);
    trimite();
    await panoulDeEsec();
    citeste(FARA_LEGATURA);
  });

  it('scriptul care nu răspunde la timp: conexiunea, nu blocantul', async () => {
    script('atârnă');
    randeaza(Suprafata);
    vi.useFakeTimers();
    trimite();
    await asteaptaTermenul();
    citeste(FARA_LEGATURA);
  });

  it('provocarea picată: nu dă vina pe blocant și lasă o nouă încercare', async () => {
    widget.pica = true;
    randeaza(Suprafata);
    trimite();
    await panoulDeEsec();
    citeste(INCA_O_DATA);
  });

  /** Serverul spune că e plin, iar a doua verificare, cea pentru listă, nu mai trece. */
  const plinApoi = (strica: () => void) => {
    const moduri: string[] = [];
    server.use(functionHandler('submit-form', async ({ request }) => {
      moduri.push((await request.json() as { mode: string }).mode);
      strica();
      return HttpResponse.json({ message: 'event_full' }, { status: 400 });
    }));
    return moduri;
  };

  it('la mutarea pe lista de așteptare, fără internet: conexiunea', async () => {
    const moduri = plinApoi(() => { script('refuzat'); faraInternet(); });
    randeaza(Suprafata);
    trimite();
    await panoulDeEsec();
    citeste(FARA_LEGATURA);
    expect(moduri).toEqual(['registration']);
  });

  it('la mutarea pe lista de așteptare, scriptul care nu răspunde: conexiunea', async () => {
    const moduri = plinApoi(() => script('atârnă'));
    randeaza(Suprafata);
    vi.useFakeTimers({ shouldAdvanceTime: true });
    trimite();
    await vi.waitFor(() => expect(moduri).toHaveLength(1));
    await asteaptaTermenul();
    citeste(FARA_LEGATURA);
  });
});

describe.each([
  ['pagina', RegistrationSection],
  ['fereastra', RegistrationForm],
])('verificarea anti-bot respinsă de server, %s', (_nume, Suprafata) => {
  const respins = () => formResponse({ status: 403, body: { error: 'captcha_failed' } });

  it('o nouă încercare păstrează câmpurile și cere alt token, fără reîncărcare', async () => {
    const picate = respins();
    randeaza(Suprafata);
    trimite();
    await panoulDeEsec();
    citeste(INCA_O_DATA);

    const reusite = formResponse();
    fireEvent.click(screen.getByRole('button', { name: 'Încearcă din nou' }));
    expect(camp('Nume *').value).toBe('Popescu');
    expect(camp('Email *').value).toBe('ana@example.com');
    apasaTrimite();
    await screen.findByRole('button', { name: 'Înscrie altă persoană' }, { timeout: 5_000 });
    expect(reusite.bodies[0].token).not.toBe(picate.bodies[0].token);
  });

  it('cu capcana completată, aceeași trimitere ar fi refuzată: rămâne reîncărcarea', async () => {
    const cereri = formResponse({ status: 400, body: { error: 'bot' } });
    randeaza(Suprafata);
    completeaza();
    fireEvent.change(document.querySelector('input[name="website"]')!, { target: { value: 'robot' } });
    apasaTrimite();
    await panoulDeEsec();
    citeste(CU_REINCARCARE);
    expect(cereri.bodies[0].hp).toBe('robot');
  });

  it('la fel la mutarea pe lista de așteptare', async () => {
    server.use(functionHandler('submit-form', async ({ request }) => {
      const { mode } = await request.json() as { mode: string };
      return mode === 'registration'
        ? HttpResponse.json({ message: 'event_full' }, { status: 400 })
        : HttpResponse.json({ error: 'captcha_failed' }, { status: 403 });
    }));
    randeaza(Suprafata);
    trimite();
    await panoulDeEsec();
    citeste(INCA_O_DATA);
  });
});

/* ---------- După refuz, panoul e în vedere ---------- */

const Amandoua = ({ ocupate = 0 }: { ocupate?: number }) => {
  const stats = { count: ocupate, participants: [], waitlist: 0 };
  const reg = useRegistration({ stats, now: inainte, showToast });
  const [deschisa, setDeschisa] = useState(false);
  return <>
    <button type="button" onClick={() => setDeschisa(true)}>Fereastra</button>
    <RegistrationSection reg={reg} stats={stats} />
    {deschisa && <div data-testid="fereastra"><RegistrationForm reg={reg} stats={stats} /></div>}
  </>;
};

describe('după un refuz panoul intră în vedere', () => {
  const aduse: Element[] = [];
  const original = Element.prototype.scrollIntoView;
  beforeEach(() => {
    aduse.length = 0;
    Element.prototype.scrollIntoView = function (this: Element) { aduse.push(this); };
  });
  afterEach(() => { Element.prototype.scrollIntoView = original; });

  const panouri = () => [...document.querySelectorAll('[data-css*="e3-reg-panel-err"]')];

  it.each([
    ['pagina', () => document.querySelector<HTMLElement>('#inscriere')!],
    ['fereastra', () => screen.getByTestId('fereastra')],
  ])('doar în formularul care a trimis: %s', async (_nume, loc) => {
    formResponse({ status: 403, body: { error: 'captcha_failed' } });
    cuConfig(<Amandoua />);
    fireEvent.click(screen.getByRole('button', { name: 'Fereastra' }));
    completeaza(loc());
    apasaTrimite(loc());
    await within(loc()).findByText('Ceva n-a mers', undefined, { timeout: 5_000 });

    expect(panouri()).toHaveLength(2);
    expect(aduse.filter((el) => panouri().includes(el))).toEqual(panouri().filter((el) => loc().contains(el)));
  });

  it('și când lista de așteptare se umple chiar la trimitere', async () => {
    formResponse({ status: 400, body: { message: 'waitlist_full' } });
    cuConfig(<Amandoua ocupate={SNAPSHOT_CONFIG.slots.total} />);
    const pagina = document.querySelector<HTMLElement>('#inscriere')!;
    completeaza(pagina);
    expect(aduse).toEqual([]);
    fireEvent.click(within(pagina).getByRole('button', { name: 'Intră pe lista de așteptare' }));
    const titlu = await within(pagina).findByText('Locurile sunt pline', undefined, { timeout: 5_000 });

    expect(aduse).toContain(titlu.parentElement);
  });
});

/* ---------- Pagina se mută doar ca răspuns la o apăsare trimisă ---------- */

describe('o reîmprospătare a locurilor nu mută singură pagina', () => {
  const aduse: Element[] = [];
  const original = Element.prototype.scrollIntoView;
  beforeEach(() => {
    aduse.length = 0;
    Element.prototype.scrollIntoView = function (this: Element) { aduse.push(this); };
  });
  afterEach(() => { Element.prototype.scrollIntoView = original; });

  const TOTAL = SNAPSHOT_CONFIG.slots.total;
  const statistici = (ocupate: number, asteptare = 0) => ({ count: ocupate, participants: [], waitlist: asteptare });
  const PLIN = () => statistici(TOTAL, SNAPSHOT_CONFIG.slots.waitlist);
  /** Ca în `useStats`: același obiect până când sosește un răspuns nou. */
  const sursa = { stats: statistici(0), asculta: new Set<() => void>() };
  const soseste = (stats: ReturnType<typeof statistici>) => { sursa.stats = stats; sursa.asculta.forEach((f) => f()); };
  const abonare = (f: () => void) => { sursa.asculta.add(f); return () => { sursa.asculta.delete(f); }; };
  const CuStatistici = ({ Suprafata }: { Suprafata: Suprafata }) => {
    const stats = useSyncExternalStore(abonare, () => sursa.stats);
    const reg = useRegistration({ stats, now: inainte, showToast });
    return <Suprafata reg={reg} stats={stats} />;
  };
  const porneste = (Suprafata: Suprafata) => {
    sursa.stats = statistici(0);
    return cuConfig(<CuStatistici Suprafata={Suprafata} />);
  };

  /** Panoul „plin” apare, dar pagina rămâne unde era. */
  const apareFaraSaMute = () => {
    aduse.length = 0;
    act(() => soseste(PLIN()));
    expect(screen.queryByText('Locurile sunt pline')).not.toBeNull();
    expect(aduse).toEqual([]);
  };

  describe.each([
    ['pagina', RegistrationSection],
    ['fereastra', RegistrationForm],
  ])('%s', (_nume, Suprafata) => {
    it('după o apăsare oprită de un câmp gol', () => {
      porneste(Suprafata);
      apasaTrimite();
      apareFaraSaMute();
    });

    it('după un refuz și „Încearcă din nou”', async () => {
      formResponse({ status: 403, body: { error: 'captcha_failed' } });
      porneste(Suprafata);
      trimite();
      await panoulDeEsec();
      fireEvent.click(screen.getByRole('button', { name: 'Încearcă din nou' }));
      apareFaraSaMute();
    });

    it('după o înscriere reușită și „Înscrie altă persoană”', async () => {
      formResponse();
      porneste(Suprafata);
      trimite();
      fireEvent.click(await screen.findByRole('button', { name: 'Înscrie altă persoană' }, { timeout: 5_000 }));
      apareFaraSaMute();
    });

    /** Serverul spune că s-au ocupat și locurile, și lista, înaintea statisticilor din pagină. */
    const ocupateIntreTimp = async () => {
      server.use(functionHandler('submit-form', async ({ request }) => {
        const { mode } = await request.json() as { mode: string };
        return HttpResponse.json({ message: mode === 'registration' ? 'event_full' : 'waitlist_full' }, { status: 400 });
      }));
      porneste(Suprafata);
      trimite();
      await vi.waitFor(() => expect(showToast).toHaveBeenLastCalledWith('error', 'Locurile și lista de așteptare s-au ocupat.'), { timeout: 5_000 });
    };

    it('panoul „plin” adus de reîmprospătarea de după trimitere intră în vedere', async () => {
      await ocupateIntreTimp();
      act(() => soseste(PLIN()));
      expect(aduse).toContain(screen.getByText('Locurile sunt pline').parentElement);
    });

    it('dar nu și cel adus de o reîmprospătare de mai târziu', async () => {
      await ocupateIntreTimp();
      act(() => soseste(statistici(TOTAL - 1)));
      apareFaraSaMute();
    });

    it('nici dacă omul a scris între timp', async () => {
      await ocupateIntreTimp();
      fireEvent.change(camp('Nume *'), { target: { value: 'Rusu' } });
      apareFaraSaMute();
    });
  });
});
