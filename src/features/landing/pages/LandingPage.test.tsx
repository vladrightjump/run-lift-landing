import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { LandingPage } from './LandingPage';
import { ComingSoon } from '../components/ComingSoon';
import { EventConfigProvider } from '../../../shared/lib/useEventConfig';
import { SNAPSHOT_CONFIG } from '../../../shared/content/eventConfig';
import { deriveEditionDates } from '../../../shared/lib/config';
import { deferred } from '../../../../tests/support/deferred';
import { formResponse } from '../../../../tests/support/publicForms';
import { raspunde } from '../../../../tests/support/linkEmail';

beforeEach(() => { vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {}, removeEventListener() {} })); });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); window.history.replaceState(null, '', '/'); });
const page = (preview?: string) => {
  window.history.replaceState(null, '', preview ? '/?preview=' + preview : '/');
  return render(<EventConfigProvider override={{ ...SNAPSHOT_CONFIG, showComingSoon: true }}><LandingPage /></EventConfigProvider>);
};

describe('fazele homepage-ului', () => {
  it('homepage-ul de grup arată programul și prima vizită fără countdown de cursă', async () => {
    // Cu o lună înainte: în ultima săptămână evenimentul urcă pe pistă, unde are numărătoarea lui.
    vi.useFakeTimers({ toFake: ['Date'], now: deriveEditionDates(SNAPSHOT_CONFIG).EVENT_DATE.getTime() - 30 * 86_400_000 });
    raspunde('public_homepage', { body: { homepage_mode: 'community' } });
    raspunde('public_trial_config', { body: { enabled: true, bot_username: 'ParkTrialBot',
      contact_text: '', next_session: { starts_at: '2099-01-06T04:10:00Z', location: 'Sala grupului' } } });
    page();
    await screen.findByRole('heading', { name: 'Noi suntem Run + Lift' });
    expect(screen.getByRole('link', { name: 'Program online' }).getAttribute('href')).toBe('/antrenament');
    const card = within(screen.getByRole('region', { name: 'Program și locație' }));
    expect((await card.findByRole('link', { name: /Rezervă primul antrenament/ })).getAttribute('href')).toBe('https://t.me/ParkTrialBot?start=trial_home');
    expect(screen.getByText('Următorul antrenament')).toBeTruthy();
    expect(card.getByText(/06:10/, { selector: 'time strong' })).toBeTruthy();
    expect(screen.queryByRole('timer')).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Antrenamente online' })).toBeNull();
    expect(screen.queryByRole('button', { name: /Anunță-mă la lansarea cursei/ })).toBeNull();
  });

  it('meniul de telefon se deschide, se închide cu Escape și după alegerea unei secțiuni', async () => {
    raspunde('public_homepage', { body: { homepage_mode: 'community' } });
    page();
    const toggle = await screen.findByRole('button', { name: 'Meniu' });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    fireEvent.keyDown(toggle, { key: 'Escape' });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(toggle);
    fireEvent.click(screen.getByRole('link', { name: 'Despre noi' }));
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
  });

  it('așteaptă răspunsul botului și nu anunță înscrieri închise pe o conexiune lentă', async () => {
    const release = deferred<void>();
    raspunde('public_homepage', { body: { homepage_mode: 'community' } });
    raspunde('public_trial_config', { asteapta: release.promise, body: { enabled: true, bot_username: 'ParkTrialBot',
      next_session: { starts_at: '2099-01-06T04:10:00Z', location: 'Sala grupului' } } });
    try {
      page();
      await screen.findByRole('heading', { name: 'Noi suntem Run + Lift' });
      await act(async () => { await new Promise(resolve => setTimeout(resolve, 2100)); });
      expect(screen.queryByText('Momentan nu sunt înscrieri deschise.')).toBeNull();
      expect(screen.queryByRole('link', { name: 'Verifică disponibilitatea' })).toBeNull();
    } finally {
      release.resolve();
    }
    expect(await screen.findByText('Următorul antrenament')).toBeTruthy();
  });

  it('afișează alternativa de rezervare când serviciul botului dă eroare', async () => {
    raspunde('public_homepage', { body: { homepage_mode: 'community' } });
    raspunde('public_trial_config', { status: 503 });
    page();
    expect((await screen.findByRole('link', { name: 'Verifică disponibilitatea' })).getAttribute('href'))
      .toBe('/despre-noi#prima-vizita');
  });

  it('arată vitrina și linkul de plată când sunt publicate programe online', async () => {
    const program = {
      id: 'forta', kind: 'cta', visible: true, title: 'Forță pentru alergători',
      eyebrow: '450 MDL', body: 'Patru săptămâni', label: 'Cumpără programul',
      href: 'https://checkout.example.com/forta', image: null, variant: 'split', tone: 'dark', motion: 'none',
    };
    raspunde('public_homepage', { body: { homepage_mode: 'community', pages: { online: [program] } } });
    page();
    expect(await screen.findByRole('heading', { name: 'Antrenamente online' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: program.title })).toBeTruthy();
    expect(screen.getByText(program.eyebrow)).toBeTruthy();
    expect(screen.getByRole('link', { name: /cumpără.*forță pentru alergători/i })).toHaveProperty('href', program.href);
  });

  it('o pagină de grup publicată goală păstrează meniul fără blocurile implicite', async () => {
    // După eveniment: cât urmează, homepage-ul de grup îi arată cardul, cu titlul lui.
    vi.useFakeTimers({ toFake: ['Date'], now: deriveEditionDates(SNAPSHOT_CONFIG).EVENT_END_DATE.getTime() + 1000 });
    raspunde('public_homepage', { body: { homepage_mode: 'race', pages: { group: [] } } });
    page('group');
    expect(await screen.findByRole('heading', { level: 1 })).toHaveProperty('textContent', 'Antrenamente în grup în Chișinău');
    expect(screen.getByRole('navigation', { name: 'Navigare principală' })).toBeTruthy();
    expect(screen.queryByRole('heading', { level: 2 })).toBeNull();
  });

  it('Coming Soon comută singur la landing după lansare', async () => {
    const launch = deriveEditionDates(SNAPSHOT_CONFIG).LAUNCH_DATE.getTime();
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    vi.setSystemTime(launch - 1000);
    page();
    expect((await screen.findByRole('heading', { level: 1 })).textContent).toMatch(/ComingSoon/);
    act(() => { vi.advanceTimersByTime(2000); });
    expect(screen.getByRole('heading', { level: 1 }).textContent).toMatch(/HyroxTrial/i);
  });

  it('leaderboard ascunde toate căile de înscriere și pune participanții primii', () => {
    page('leaderboard');
    expect(screen.queryByRole('button', { name: /Trimite înscrierea/ })).toBeNull();
    expect(screen.queryByRole('link', { name: /Înscrie-te/ })).toBeNull();
    expect(screen.getAllByRole('heading', { level: 2 })[0].textContent).toBe('Cine vine');
  });

  it('după data cursei păstrează o intrare pentru prima vizită și ascunde data expirată', async () => {
    render(<ComingSoon variant="next-session" target={new Date('2020-09-26T07:00:00Z')} showToast={() => {}} />);
    expect(screen.queryByText(/26 septembrie/)).toBeNull();
    expect(screen.getByText(/Data următoarei curse va fi anunțată/)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Vin prima dată' })).toBeTruthy();
  });

  it('next arată ecranul următorului antrenament', () => {
    page('next');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Ne vedemcurând');
    expect(screen.getByRole('button', { name: /Anunță-mă/ })).toBeDefined();
  });

  it('linkul de preview între ediții funcționează și înainte de lansare', () => {
    const launch = deriveEditionDates(SNAPSHOT_CONFIG).LAUNCH_DATE.getTime();
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    vi.setSystemTime(launch - 1000);

    page('next');

    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Ne vedemcurând');
  });
});

describe('formularul Coming Soon', () => {
  it('validarea goală rămâne lângă câmpuri fără să trimită', async () => {
    const requests = formResponse();
    const toast = vi.fn();
    render(<ComingSoon showToast={toast} />);
    fireEvent.click(screen.getByRole('button', { name: /Anunță-mă/ }));
    fireEvent.click(screen.getByRole('button', { name: /^Anunță-mă$/ }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith('error', expect.any(String)));
    expect(requests.count).toBe(0);
    expect((screen.getByLabelText('Nume') as HTMLInputElement).value).toBe('');
    expect((screen.getByLabelText('Email') as HTMLInputElement).value).toBe('');
  });

  it('emailul invalid rămâne pe formular fără comandă', async () => {
    const requests = formResponse();
    const toast = vi.fn();
    render(<ComingSoon showToast={toast} />);
    fireEvent.click(screen.getByRole('button', { name: /Anunță-mă/ }));
    for (const [label, value] of Object.entries({ Nume: 'Popescu', Prenume: 'Ana', Email: 'invalid', Telefon: '069123456' })) fireEvent.change(screen.getByLabelText(label), { target: { value } });
    fireEvent.click(screen.getByRole('button', { name: /^Anunță-mă$/ }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith('error', expect.any(String)));
    expect(requests.count).toBe(0);
    expect(screen.getByRole('dialog')).toBeDefined();
  });

  it('duplicatul afișează succesul existent', async () => {
    formResponse({ status: 409, text: 'duplicate' });
    render(<ComingSoon showToast={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: /Anunță-mă/ }));
    for (const [label, value] of Object.entries({ Nume: 'Popescu', Prenume: 'Ana', Email: 'ana@example.com', Telefon: '069123456' })) fireEvent.change(screen.getByLabelText(label), { target: { value } });
    fireEvent.click(screen.getByRole('button', { name: /^Anunță-mă$/ }));
    await screen.findByRole('heading', { name: /Ești deja pe listă/ });
  });

  it('eroarea de server păstrează formularul și anunță vizitatorul', async () => {
    formResponse({ status: 500, text: 'failed' });
    const toast = vi.fn();
    render(<ComingSoon showToast={toast} />);
    fireEvent.click(screen.getByRole('button', { name: /Anunță-mă/ }));
    for (const [label, value] of Object.entries({ Nume: 'Popescu', Prenume: 'Ana', Email: 'ana@example.com', Telefon: '069123456' })) fireEvent.change(screen.getByLabelText(label), { target: { value } });
    fireEvent.click(screen.getByRole('button', { name: /^Anunță-mă$/ }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith('error', expect.stringMatching(/nu am putut trimite/i)));
    expect((screen.getByLabelText('Email') as HTMLInputElement).value).toBe('ana@example.com');
    expect(screen.getByRole('dialog')).toBeDefined();
  });

  it('Esc închide formularul', () => {
    render(<ComingSoon showToast={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: /Anunță-mă/ }));
    expect(screen.getByRole('dialog')).toBeDefined();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
