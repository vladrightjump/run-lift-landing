import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GiveawayForm } from '../../src/features/giveaway/components/GiveawayForm';
import { EventNotify } from '../../src/features/landing/components/EventNotify';
import { formResponse } from '../support/publicForms';

/**
 * Ce citește cine e oprit de verificarea anti-bot pe „anunță-mă” și pe giveaway. Aceleași fraze ca
 * la înscriere (`refuzAntiBot.test.tsx`); anti-bot-ul e cel adevărat, dublu e doar Cloudflare.
 */
vi.hoisted(() => { vi.stubEnv('VITE_TURNSTILE_SITE_KEY', 'cheie-de-test'); });
vi.mock('../../src/shared/lib/monitoring', () => ({ logClientError: vi.fn(), setMonitoringEdition: vi.fn() }));

const FARA_LEGATURA = 'Înscrierea nu a putut fi trimisă. Verifică conexiunea la internet și încearcă din nou.';
const NEINCARCAT = 'Verificarea anti-bot nu s-a putut încărca. Verifică conexiunea sau dezactivează blocantul de reclame, apoi încearcă din nou.';
const INCA_O_DATA = 'Verificarea anti-bot nu a trecut. Încearcă din nou.';
const CU_REINCARCARE = 'Verificarea anti-bot nu a trecut. Reîncarcă pagina și încearcă din nou.';

const widget = { opts: {} as Record<string, (token?: string) => unknown>, pica: false, tokenuri: 0 };
const turnstile = {
  render: (_el: HTMLElement, opts: Record<string, unknown>) => { widget.opts = opts as typeof widget.opts; return 'w'; },
  reset: () => {},
  execute: () => queueMicrotask(() => widget.pica ? widget.opts['error-callback']() : widget.opts.callback(`tok-${++widget.tokenuri}`)),
};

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

const camp = (eticheta: string) => screen.getByLabelText<HTMLInputElement>(eticheta);
const scrie = (valori: Record<string, string>) => {
  for (const [eticheta, value] of Object.entries(valori)) fireEvent.change(camp(eticheta), { target: { value } });
};

type Formular = {
  nume: string; Formular: () => React.ReactNode; valori: Record<string, string>;
  bifa: () => void; buton: RegExp; reusit: string;
};
const FORMULARE: Formular[] = [
  {
    nume: '„anunță-mă”',
    Formular: () => <EventNotify />,
    valori: { Prenume: 'Ana', Email: 'ana@example.com' },
    bifa: () => {},
    buton: /Anunță-mă/,
    reusit: 'Mai e un pas: confirmă adresa din emailul pe care ți l-am trimis.',
  },
  {
    nume: 'giveaway',
    Formular: () => <GiveawayForm sfarsit={null} onInchis={() => {}} />,
    valori: { 'Nume și prenume': 'Ana Popescu', Telefon: '069123456', Email: 'ana@example.com', Instagram: '@ana.run' },
    bifa: () => fireEvent.click(screen.getByRole('checkbox', { name: /accept regulamentul/i })),
    buton: /Intră în giveaway/,
    reusit: 'Ești în giveaway!',
  },
];

beforeEach(() => {
  widget.pica = false;
  window.turnstile = turnstile;
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); delete window.turnstile; });

describe.each(FORMULARE)('verificarea anti-bot pe $nume', ({ Formular, valori, bifa, buton, reusit }) => {
  const apasa = () => fireEvent.click(screen.getByRole('button', { name: buton }));
  const trimite = () => { render(<Formular />); scrie(valori); bifa(); apasa(); };

  /** Un singur mesaj, cel cerut, iar ce era scris rămâne. */
  const citeste = async (text: string) => {
    expect((await screen.findByRole('alert')).textContent).toBe(text);
    for (const [eticheta, value] of Object.entries(valori)) expect(camp(eticheta).value).toBe(value);
  };

  it('scriptul neîncărcat cu internet: blocantul și conexiunea', async () => {
    script('refuzat');
    trimite();
    await citeste(NEINCARCAT);
  });

  it('fără internet: conexiunea', async () => {
    script('refuzat');
    faraInternet();
    trimite();
    await citeste(FARA_LEGATURA);
  });

  it('scriptul care nu răspunde la timp: conexiunea', async () => {
    script('atârnă');
    vi.useFakeTimers({ shouldAdvanceTime: true });
    trimite();
    await act(() => vi.advanceTimersByTimeAsync(11_000));
    await citeste(FARA_LEGATURA);
  });

  it('provocarea picată: o nouă încercare, fără blocant', async () => {
    widget.pica = true;
    trimite();
    await citeste(INCA_O_DATA);
  });

  it('refuzată de server: rămâne ce e scris, iar a doua încercare ia alt token și trece', async () => {
    const picate = formResponse({ status: 403, body: { error: 'captcha_failed' } });
    trimite();
    await citeste(INCA_O_DATA);

    const reusite = formResponse();
    apasa();
    await screen.findByText(reusit);
    expect(reusite.bodies[0].token).not.toBe(picate.bodies[0].token);
  });

  it('cu capcana completată, aceeași trimitere ar fi refuzată: rămâne reîncărcarea', async () => {
    formResponse({ status: 400, body: { error: 'bot' } });
    render(<Formular />);
    scrie(valori);
    bifa();
    fireEvent.change(document.querySelector('input[name="website"]')!, { target: { value: 'robot' } });
    apasa();
    await citeste(CU_REINCARCARE);
  });
});
