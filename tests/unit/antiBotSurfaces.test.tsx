import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { ReactElement } from 'react';
import { EventConfigProvider } from '../../src/shared/lib/useEventConfig';
import { SNAPSHOT_CONFIG } from '../../src/shared/content/eventConfig';
import { HONEYPOT_NAME } from '../../src/features/inscriere/lib/antiBot';
import { useRegistration } from '../../src/features/inscriere/hooks/useRegistration';
import { RegistrationSection } from '../../src/features/inscriere/components/RegistrationSection';
import { RegistrationForm } from '../../src/features/inscriere/components/RegistrationForm';
import { EventNotify } from '../../src/features/landing/components/EventNotify';
import { ComingSoon } from '../../src/features/landing/components/ComingSoon';
import { server } from '../support/vitest.setup';
import { rpcResponse } from '../support/responses';
import { DespreNoi } from '../../src/features/despre-noi/pages/DespreNoiPage';
import { EmailLogin } from '../../src/shared/ui/EmailLogin';
import { GiveawayForm } from '../../src/features/giveaway/components/GiveawayForm';

/**
 * Fiecare formular public trebuie să aibă capcana anti-bot ÎN `<form>`.
 *
 * De ce există testul ăsta și nu doar o convenție: exact asta s-a rupt tăcut o
 * dată deja. `RegistrationForm.tsx` a apărut pe `main` după ce PR-ul anti-bot
 * fusese scris — merge-ul l-a lăsat în pace, testele erau verzi, iar pagina
 * `/inscriere` și overlay-ul de pe landing trimiteau fără capcană. Un formular
 * nou fără honeypot nu strică nimic vizibil; se vede doar când intră boții.
 *
 * Se randează componentele care dețin un `<form>`.
 * `RegistrationOverlay` și `Inscriere` sunt acoperite tranzitiv: ambele randează
 * `RegistrationForm`, deci randarea lor ar retesta același markup târând după ea
 * `window.history`, `useStats` și countdown-urile.
 *
 * Dacă adaugi un formular public nou, adaugă-l aici. Dacă testul pică, lipsește
 * `{...hpProps}` pe un `<input>` din interiorul `<form>`-ului.
 */

/**
 * Momentul citit de formular, ținut în afara randării: `Date.now()` în corpul
 * componentei e impur. Se umple în `beforeEach`, DUPĂ `setSystemTime` — la
 * încărcarea modulului ceasul fals nu există încă, iar ora reală e după
 * deadline-ul ediției, deci n-ar exista niciun `<form>` de verificat.
 */
let acum = 0;

/** Formularul de înscriere are nevoie de `useRegistration`; îl dăm printr-un wrapper. */
const CuInscriere = ({ variant }: { variant: 'sectiune' | 'formular' }) => {
  const reg = useRegistration({
    stats: null,
    now: acum,

    showToast: () => {},
  });
  return variant === 'sectiune' ? (
    <RegistrationSection reg={reg} stats={null} />
  ) : (
    <RegistrationForm reg={reg} stats={null} />
  );
};

const SUPRAFETE: { nume: string; element: () => ReactElement; deschide?: string }[] = [
  { nume: 'Conectare prin email', element: () => <EmailLogin /> },
  {
    nume: 'RegistrationSection (secțiunea 03 de pe landing)',
    element: () => <CuInscriere variant="sectiune" />,
  },
  {
    nume: 'RegistrationForm (pagina /inscriere + overlay-ul de pe landing)',
    element: () => <CuInscriere variant="formular" />,
  },
  {
    // Formularul stă într-un modal: fără click pe CTA nu există `<form>` de verificat.
    nume: 'ComingSoon (anunță-mă la lansare)',
    element: () => <ComingSoon showToast={() => {}} />,
    deschide: 'Anunță-mă la lansarea cursei',
  },
  { nume: 'EventNotify (următorul eveniment, pe homepage)', element: () => <EventNotify /> },
  {
    nume: 'DespreNoi (cere informații)',
    element: () => <DespreNoi />,
  },
  {
    // Pagina `/giveaway` îl arată doar după ce află că giveaway-ul e deschis;
    // aici se randează direct, ca `<form>`-ul să existe din prima.
    nume: 'GiveawayForm (pagina /giveaway)',
    element: () => <GiveawayForm sfarsit="2026-11-30T18:00:00Z" onInchis={() => {}} />,
  },
];

/**
 * Garda care nu depinde de memoria nimănui.
 *
 * Testul de randare de mai jos verifică o listă scrisă de mână — exact felul de
 * listă pe care cineva uită s-o completeze, adică fix greșeala care a produs
 * `RegistrationForm.tsx` fără capcană. Ăsta întreabă sistemul de fișiere: orice
 * `.tsx` din `src/` care conține `<form` trebuie să menționeze și `hpProps`.
 */
describe('niciun formular din src/ nu scapă fără capcană', () => {
  /**
   * `<form>`-urile care NU sunt publice: autentificarea în backoffice și
   * formularele ecranelor grupului din parc, care stau în spatele ei (tokenul de
   * sesiune e verificat de fiecare funcție `admin_sala_*`). Un bot fără cont nu
   * ajunge la ele, deci capcana n-ar prinde nimic.
   */
  const EXCEPTII = new Set([
    // Formularele din cont cer o sesiune verificată.
    'src/features/cont/components/TabCont.tsx',
    'src/features/cont/components/Recorduri.tsx',
    'src/features/cont/components/ObiectiveleMele.tsx',
    'src/features/cont/components/Feedback.tsx',
    'src/features/cont/components/FormularMesaj.tsx',
    'src/features/cont/components/AdaugaEmail.tsx',
    'src/features/admin/pages/AdminLogin.tsx',
    'src/features/admin/pages/ParolaUitata.tsx', // Formularul apare după confirmarea Google.
    'src/features/admin/zones/antrenamente/EcranPrezente.tsx',
    'src/features/admin/zones/antrenamente/prezente/MarcheazaDeMana.tsx', // Desprins din EcranPrezente.
    'src/features/admin/zones/antrenamente/DialogMembru.tsx',
    'src/features/admin/zones/antrenamente/DialogZiNastere.tsx',
    'src/features/admin/zones/antrenamente/oameni/DialogNastere.tsx',
    'src/features/admin/zones/antrenamente/EcranBot.tsx',
    'src/features/admin/zones/antrenamente/EcranDonatii.tsx',
    'src/features/admin/zones/antrenamente/EcranMesaje.tsx',
    'src/features/admin/zones/antrenamente/RaspunsLaMembru.tsx',
    'src/features/admin/zones/antrenamente/EcranConturi.tsx', // Sesiune admin și reconfirmarea parolei la delegare.
    'src/features/admin/zones/antrenamente/InvitatiiAdmin.tsx', // La fel.
    'src/features/admin/zones/antrenamente/TrialSettings.tsx',
    'src/features/admin/zones/site/GroupHomeEditor.tsx',
  ]);

  it('fiecare fișier cu <form> folosește hpProps', () => {
    const radacina = path.resolve(__dirname, '../..');
    const fisiere: string[] = [];
    const scaneaza = (dir: string) => {
      for (const intrare of readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, intrare.name);
        if (intrare.isDirectory()) scaneaza(p);
        else if (intrare.name.endsWith('.tsx') && !intrare.name.endsWith('.test.tsx')) fisiere.push(p);
      }
    };
    scaneaza(path.join(radacina, 'src'));

    const fataCapcana = fisiere
      .filter((f) => readFileSync(f, 'utf8').includes('<form'))
      .map((f) => path.relative(radacina, f))
      .filter((rel) => !EXCEPTII.has(rel))
      .filter((rel) => !readFileSync(path.join(radacina, rel), 'utf8').includes('hpProps'));

    expect(
      fataCapcana,
      `Formular public fără capcană anti-bot: ${fataCapcana.join(', ')}. ` +
        'Adaugă `<input type="text" {...hpProps} />` în <form> și componenta în SUPRAFETE.'
    ).toEqual([]);
  });
});

describe('capcana anti-bot e pe toate formularele publice', () => {
  beforeEach(() => {
    // Ora fixată înainte de deadline, ca formularul de înscriere să fie deschis:
    // după închidere `showForm` e false și n-ar exista niciun `<form>` de verificat.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(SNAPSHOT_CONFIG.start).getTime() - 7 * 24 * 3600 * 1000);
    acum = Date.now();
    server.use(rpcResponse('public_homepage', {}), rpcResponse('public_training_reels', {}));
    // jsdom n-are `matchMedia`; `heroVideoSrc` și efectele de mișcare îl cer.
    vi.stubGlobal(
      'matchMedia',
      vi.fn().mockReturnValue({
        matches: false,
        addEventListener: () => {},
        removeEventListener: () => {},
        addListener: () => {},
        removeListener: () => {},
      })
    );
    vi.stubGlobal('IntersectionObserver', class {
      observe() {}
      unobserve() {}
      disconnect() {}
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    cleanup();
  });

  it.each(SUPRAFETE)('$nume are honeypot în <form>', async ({ element, deschide }) => {
    const { container } = render(
      <EventConfigProvider override={SNAPSHOT_CONFIG}>{element()}</EventConfigProvider>
    );

    if (deschide) fireEvent.click(screen.getByRole('button', { name: deschide }));

    const formulare = await waitFor(() => {
      const forms = Array.from(container.querySelectorAll('form'));
      expect(forms.length).toBeGreaterThan(0);
      return forms;
    });

    for (const form of formulare) {
      expect(form.querySelector(`input[name="${HONEYPOT_NAME}"]`)).not.toBeNull();
    }
  });
});
