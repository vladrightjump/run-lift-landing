import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { ReactElement } from 'react';
import { EventConfigProvider } from '../../src/shared/lib/useEventConfig';
import { SNAPSHOT_CONFIG } from '../../src/shared/content/eventConfig';
import { useRegistration } from '../../src/features/inscriere/hooks/useRegistration';
import { RegistrationSection } from '../../src/features/inscriere/components/RegistrationSection';
import { RegistrationForm } from '../../src/features/inscriere/components/RegistrationForm';
import { EventNotify } from '../../src/features/landing/components/EventNotify';
import { ComingSoon } from '../../src/features/landing/components/ComingSoon';
import { DespreNoi } from '../../src/features/despre-noi/pages/DespreNoiPage';
import { GiveawayForm } from '../../src/features/giveaway/components/GiveawayForm';
import { server } from '../support/vitest.setup';
import { rpcResponse } from '../support/responses';

/**
 * Lângă butonul fiecărui formular public care trimite date personale stă linkul spre
 * politica de confidențialitate. Se deschide în alt tab, ca omul să nu piardă ce a scris.
 *
 * Un formular public nou se adaugă aici, ca în `antiBotSurfaces.test.tsx`.
 */
const PROPOZITIA = 'Vezi cum îți folosim datele în politica de confidențialitate.';

let acum = 0;

const CuInscriere = ({ variant }: { variant: 'sectiune' | 'formular' }) => {
  const reg = useRegistration({ stats: null, now: acum, showToast: () => {} });
  return variant === 'sectiune' ? <RegistrationSection reg={reg} stats={null} /> : <RegistrationForm reg={reg} stats={null} />;
};

const FORMULARE: { nume: string; element: () => ReactElement; deschide?: string }[] = [
  { nume: 'înscrierea din secțiunea de pe landing', element: () => <CuInscriere variant="sectiune" /> },
  { nume: 'înscrierea de pe /inscriere și din fereastra de pe landing', element: () => <CuInscriere variant="formular" /> },
  { nume: '„Anunță-mă la lansare”', element: () => <ComingSoon showToast={() => {}} />, deschide: 'Anunță-mă la lansarea cursei' },
  { nume: '„Anunță-mă” pentru următorul eveniment', element: () => <EventNotify /> },
  { nume: 'cererea de informații de pe /despre-noi', element: () => <DespreNoi /> },
  { nume: 'giveaway', element: () => <GiveawayForm sfarsit={null} onInchis={() => {}} /> },
];

describe('linkul spre politică, lângă formularele publice', () => {
  beforeEach(() => {
    // Înainte de start, altfel formularul de înscriere e închis.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(SNAPSHOT_CONFIG.start).getTime() - 7 * 24 * 3600 * 1000);
    acum = Date.now();
    server.use(rpcResponse('public_homepage', {}), rpcResponse('public_training_reels', {}));
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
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

  it.each(FORMULARE)('$nume: are linkul sub buton, în alt tab', async ({ element, deschide }) => {
    const { container } = render(<EventConfigProvider override={SNAPSHOT_CONFIG}>{element()}</EventConfigProvider>);
    if (deschide) fireEvent.click(screen.getByRole('button', { name: deschide }));

    const form = await waitFor(() => {
      const gasit = container.querySelector('form');
      expect(gasit).not.toBeNull();
      return gasit!;
    });

    const link = within(form).getByRole('link', { name: 'politica de confidențialitate' });
    expect(link.getAttribute('href')).toBe('/confidentialitate');
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toContain('noopener');
    expect(link.parentElement?.textContent).toBe(PROPOZITIA);
    // Într-o etichetă, apăsarea pe link ar atinge și bifa.
    expect(link.closest('label')).toBeNull();

    const trimite = form.querySelector('button[type="submit"]')!;
    expect(trimite.compareDocumentPosition(link) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
