// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';
import { participant } from '../../../../../tests/support/builders/registrations';

/**
 * Compunerea unui email, văzută din cele două ecrane care o folosesc:
 * difuzarea din ediția deschisă și anunțul către toți cei de până acum.
 *
 * Scrise pe codul dinaintea unirii lor, ca să se vadă că niciunul nu pierde
 * ceva când editorul devine comun.
 */

const api = vi.hoisted(() => ({
  listEmailTemplates: vi.fn(async () => []),
  listLaunchNotifications: vi.fn(async () => []),
  previewAnunt: vi.fn(async () => ({
    total: 2,
    destinatari: [
      { email: 'ana@exemplu.ro', nume: 'Ana Popescu', ultima_editie: 6 },
      { email: 'ion@exemplu.ro', nume: 'Ion Rusu', ultima_editie: 4 },
    ],
  })),
}));

vi.mock('./api', async (original) => ({ ...(await original<typeof import('./api')>()), ...api }));

const { AdminEmailTab } = await import('./AdminEmailTab');
const { AnuntIstoric } = await import('./AnuntIstoric');
const { FurnizorSesiuneAdmin } = await import('../../data/adminSession');

const rows = [
  participant({ id: 'r1', nume: 'Ana Popescu', email: 'ana@exemplu.ro' }),
  participant({ id: 'r2', nume: 'Ion Rusu', email: 'ion@exemplu.ro' }),
];

const ECRANE = [
  {
    nume: 'difuzarea',
    ecran: <AdminEmailTab rows={rows} waitlist={[]} editie={7} emailLog={[]} readOnly={false} />,
    mesaj: 'Scrie mesajul aici…',
    subiect: 'Subiectul emailului',
    fara: 'Selectează cel puțin un destinatar pentru previzualizare.',
    toti: /^Toți participanții/,
  },
  {
    nume: 'anunțul',
    ecran: <AnuntIstoric editie={7} emailLog={[]} readOnly={false} audiente={null} />,
    mesaj: 'Scrie anunțul aici…',
    subiect: 'Subiectul anunțului',
    fara: 'Niciun destinatar selectat pentru previzualizare.',
    toti: /^Toți participanții de până acum/,
  },
];

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe.each(ECRANE)('compunerea — $nume', ({ ecran, mesaj, subiect, fara, toti }) => {
  const monteaza = async () => {
    render(
      <FurnizorSesiuneAdmin token="t" onAuthError={() => false} showToast={() => {}}>
        {ecran}
      </FurnizorSesiuneAdmin>
    );
    await screen.findByText('1 / 2');
  };
  const camp = () => screen.getByPlaceholderText(mesaj) as HTMLTextAreaElement;

  it('câmpul inserat ajunge la cursor și înlocuiește selecția', async () => {
    await monteaza();
    fireEvent.change(camp(), { target: { value: 'Salut, X! Pa.' } });
    camp().setSelectionRange(7, 8);
    fireEvent.click(screen.getByRole('button', { name: '{prenume}' }));
    expect(camp().value).toBe('Salut, {prenume}! Pa.');
  });

  it('după inserare cursorul revine în text, după câmp', async () => {
    await monteaza();
    fireEvent.change(camp(), { target: { value: 'Salut, X! Pa.' } });
    camp().setSelectionRange(7, 8);
    fireEvent.click(screen.getByRole('button', { name: '{prenume}' }));
    await waitFor(() => expect(document.activeElement).toBe(camp()));
    expect(camp().selectionStart).toBe('Salut, {prenume}'.length);
    expect(camp().selectionEnd).toBe('Salut, {prenume}'.length);
  });

  it('previzualizarea completează datele și se oprește la capete', async () => {
    await monteaza();
    fireEvent.change(screen.getByPlaceholderText(subiect), { target: { value: 'Pentru {nume}' } });
    fireEvent.click(screen.getByRole('button', { name: '‹' }));
    expect(screen.getByText('1 / 2')).toBeDefined();
    expect(screen.getByText('Pentru Ana Popescu')).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: '›' }));
    fireEvent.click(screen.getByRole('button', { name: '›' }));
    expect(screen.getByText('2 / 2')).toBeDefined();
    expect(screen.getByText('Pentru Ion Rusu')).toBeDefined();
  });

  it('fără destinatari spune ce lipsește', async () => {
    await monteaza();
    fireEvent.click(screen.getByRole('checkbox', { name: toti }));
    expect(screen.getByText(fara)).toBeDefined();
    expect(screen.getByText('0 / 0')).toBeDefined();
  });
});
