// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, waitFor, fireEvent, within } from '@testing-library/react';
import type { adminApiMock } from '../../../../tests/support/adminHarness';
import type { Prezenta } from '../zones/evenimente/api';

/**
 * Scrierile din ecranul Participanți: adăugarea, editarea și prezența.
 *
 * Scrise pe codul dinaintea mutării ecranului din `AdminDashboard`, ca
 * împărțirea fișierului să se verifice față de comportamentul de atunci.
 */

const api = vi.hoisted(() => ({
  current: null as ReturnType<typeof adminApiMock> | null,
  setPrezenta: null as ReturnType<typeof vi.fn> | null,
}));

vi.mock('../zones/evenimente/api', async (original) => {
  const actual = await original<Record<string, unknown>>();
  const { adminApiMock: build, participant: p } = await import('../../../../tests/support/adminHarness');
  api.current = build(vi, {
    registrations: [
      p({ id: 'r1', nume: 'Ana Popescu', email: 'ana@exemplu.ro', telefon: '069111222' }),
      p({ id: 'r2', nume: 'Mihai Ionescu', email: 'mihai@exemplu.ro' }),
    ],
  });
  api.setPrezenta = vi.fn(async (_token: string, _id: string, _date: Prezenta) => undefined);
  return { ...actual, ...api.current, setPrezenta: api.setPrezenta };
});

vi.mock('../../inscriere/data/api', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  sendConfirmationEmail: vi.fn(async () => undefined),
}));

const { AdminDashboard } = await import('./AdminDashboard');
const { SubmitHttpError } = await import('../../../shared/lib/errors');

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  window.location.hash = '';
});

const randeaza = async () => {
  window.location.hash = '#participanti';
  render(<AdminDashboard token="token-test" onLogout={() => {}} onExpired={() => {}} />);
  await screen.findByText('Ana Popescu');
};

const scrie = (eticheta: string, valoare: string) =>
  fireEvent.change(screen.getByLabelText(eticheta), { target: { value: valoare } });
const valoarea = (eticheta: string) => (screen.getByLabelText(eticheta) as HTMLInputElement).value;
const apasa = (nume: string | RegExp, index = 0) =>
  fireEvent.click(screen.getAllByRole('button', { name: nume })[index]);

const completeaza = (date: { nume?: string; telefon?: string; email?: string } = {}) => {
  scrie('Nume', date.nume ?? 'Ion Creangă');
  scrie('Telefon', date.telefon ?? '069333444');
  scrie('Email', date.email ?? 'ion@exemplu.ro');
};

describe('Participanți — adăugarea', () => {
  it.each([
    ['numele dintr-un singur cuvânt', { nume: 'Ion' }, 'Scrie numele complet (nume și prenume).'],
    ['telefonul greșit', { telefon: '12' }, 'Numărul de telefon nu arată valid.'],
    ['emailul greșit', { email: 'ion@' }, 'Emailul nu arată valid.'],
  ])('refuză %s fără să ceară nimic serverului', async (_caz, date, mesaj) => {
    await randeaza();
    apasa('+ Adaugă');
    completeaza(date);
    apasa('Salvează');

    expect(await screen.findByText(mesaj)).toBeDefined();
    expect(api.current?.addRegistration).not.toHaveBeenCalled();
  });

  it('trimite datele curățate, închide rândul și confirmă', async () => {
    await randeaza();
    apasa('+ Adaugă');
    completeaza({ nume: '  Ion Creangă ', telefon: '069 333 444', email: ' ion@exemplu.ro ' });
    apasa('Salvează');

    expect(await screen.findByText('Ion Creangă a fost adăugat.')).toBeDefined();
    const [, date] = api.current!.addRegistration.mock.calls.at(-1)!;
    expect(date).toMatchObject({ nume: 'Ion Creangă', email: 'ion@exemplu.ro' });
    expect(date.telefon).not.toContain(' ');
    expect(screen.queryByLabelText('Nume')).toBeNull();
  });

  it.each([
    ['ediția plină', new SubmitHttpError(400, '{"message":"event_full"}'), 'Ediția e plină — s-a ocupat ultimul loc între timp.'],
    ['adresa deja înscrisă', new SubmitHttpError(409, ''), 'Există deja o înscriere cu acest email.'],
    ['orice altceva', new Error('rețea căzută'), 'Nu am putut salva. Încearcă din nou.'],
  ])('refuzul pentru %s spune de ce și păstrează rândul', async (_caz, refuz, mesaj) => {
    await randeaza();
    api.current!.addRegistration.mockRejectedValueOnce(refuz);
    apasa('+ Adaugă');
    completeaza();
    apasa('Salvează');

    expect(await screen.findByText(mesaj)).toBeDefined();
    expect(valoarea('Nume')).toBe('Ion Creangă');
  });
});

describe('Participanți — editarea', () => {
  it('pornește cu datele rândului și trimite id-ul lui', async () => {
    await randeaza();
    apasa('Editează');
    expect(valoarea('Nume')).toBe('Ana Popescu');
    expect(valoarea('Email')).toBe('ana@exemplu.ro');

    scrie('Nume', 'Ana Maria Popescu');
    apasa('Salvează modificările');

    expect(await screen.findByText('Ana Maria Popescu a fost actualizat.')).toBeDefined();
    const [, id, date] = api.current!.updateRegistration.mock.calls.at(-1)!;
    expect(id).toBe('r1');
    expect(date.nume).toBe('Ana Maria Popescu');
    expect(api.current?.addRegistration).not.toHaveBeenCalled();
  });

  it('refuză aceleași date greșite ca adăugarea', async () => {
    await randeaza();
    apasa('Editează');
    scrie('Email', 'ana@');
    apasa('Salvează modificările');

    expect(await screen.findByText('Emailul nu arată valid.')).toBeDefined();
    expect(api.current?.updateRegistration).not.toHaveBeenCalled();
  });

  it('„+ Adaugă" după „Editează" pornește de la un rând gol', async () => {
    await randeaza();
    apasa('Editează');
    apasa('+ Adaugă');
    apasa('+ Adaugă');

    expect(valoarea('Nume')).toBe('');
    expect(screen.getByRole('button', { name: 'Salvează' })).toBeDefined();
  });
});

describe('Participanți — prezența', () => {
  it('salvează pentru rândul ales și închide dialogul', async () => {
    await randeaza();
    apasa('Prezență');
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText('Număr de concurs'), { target: { value: '7' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Salvează' }));

    expect(await screen.findByText('Prezența pentru Ana Popescu a fost salvată.')).toBeDefined();
    expect(api.setPrezenta!.mock.calls.at(-1)!.slice(1, 3)).toEqual([
      'r1',
      { prezent: null, numar: 7, timp_final: null },
    ]);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('numărul dat deja altcuiva e refuzat pe nume, cu dialogul deschis', async () => {
    await randeaza();
    api.setPrezenta!.mockRejectedValueOnce(new Error('Supabase 400: {"message":"numar_duplicat"}'));
    apasa('Prezență');
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Salvează' }));

    expect(await screen.findByText('Numărul e deja dat altcuiva din ediția asta.')).toBeDefined();
    expect(screen.getByRole('dialog')).toBeDefined();
  });
});

describe('Participanți — ce rămâne când schimbi ecranul', () => {
  it('căutarea și rândul început sunt la locul lor la întoarcere', async () => {
    await randeaza();
    fireEvent.change(screen.getByLabelText('Caută în lista de participanți'), { target: { value: 'ana' } });
    apasa('+ Adaugă');
    scrie('Nume', 'Ion Cre');

    const sina = screen.getByRole('navigation', { name: 'Zone și ecrane' });
    fireEvent.click(within(sina).getByRole('button', { name: /^Mesaje/ }));
    await waitFor(() => expect(screen.queryByLabelText('Nume')).toBeNull());
    fireEvent.click(within(sina).getByRole('button', { name: /^Participanți/ }));

    await screen.findByText('Ana Popescu');
    expect(valoarea('Caută în lista de participanți')).toBe('ana');
    expect(screen.queryByText('Mihai Ionescu')).toBeNull();
    expect(valoarea('Nume')).toBe('Ion Cre');
  });
});

describe('Participanți — cine avea loc iese din așteptare', () => {
  it('după adăugare, organizatorul vede cine a ieșit și de ce', async () => {
    await randeaza();
    api.current!.listAdminEvents.mockResolvedValue([
      {
        id: 'e1',
        created_at: '2026-10-13T09:00:00Z',
        tip: 'scos_din_asteptare',
        detaliu: { nume: 'Ion Creangă', email: 'ion@exemplu.ro', editie: 7 },
      },
    ]);
    apasa('+ Adaugă');
    completeaza();
    apasa('Salvează');

    expect(
      await screen.findByText('Ion Creangă avea și loc, deci a ieșit din lista de așteptare.')
    ).toBeDefined();
    const rand = document.querySelector('[data-css~="admin-activity-item"]') as HTMLElement;
    expect(rand.textContent).toContain('Ion Creangă scos din așteptare, fiindcă avea și loc · ion@exemplu.ro');
    expect(rand.textContent).not.toContain('promovat');
  });
});

describe('Participanți — ce se întâmplă în urma unei ștergeri nu acoperă ce contează', () => {
  const eveniment = (tip: string, detaliu: Record<string, unknown>) => ({
    id: tip,
    created_at: '2026-10-13T09:00:00Z',
    tip,
    detaliu: { editie: 7, ...detaliu },
  });
  const iesit = eveniment('scos_din_asteptare', { nume: 'Ana Popescu', email: 'ana@exemplu.ro', cedat: true });
  const urcat = eveniment('auto_promote', { nume: 'Ion Creangă', email: 'ion@exemplu.ro' });

  /** Șterge primul participant, apoi aduce jurnalul ca la revenirea în tab. */
  const stergeSiAfla = async (...evenimente: ReturnType<typeof eveniment>[]) => {
    // `clearAllMocks` nu uită ce răspundea jurnalul în testul dinainte.
    api.current!.listAdminEvents.mockResolvedValue([]);
    await randeaza();
    apasa('Șterge');
    fireEvent.click(await screen.findByRole('button', { name: 'Da, șterge' }));
    await screen.findByRole('button', { name: 'Anulează' });
    api.current!.listAdminEvents.mockResolvedValue(evenimente);
    fireEvent(document, new Event('visibilitychange'));
    await waitFor(() =>
      expect(document.querySelector('[data-css~="admin-activity"]')?.textContent).toContain('Ana Popescu scos')
    );
  };

  it('„Anulează” rămâne când omul șters iese și din așteptare', async () => {
    await stergeSiAfla(iesit);

    expect(screen.getByRole('button', { name: 'Anulează' })).toBeDefined();
    expect(screen.getByRole('status').textContent).toContain('Ana Popescu a fost șters.');
  });

  it('rămâne anunțul despre cel care a urcat', async () => {
    await stergeSiAfla(urcat, iesit);

    expect(await screen.findByText('Ion Creangă a fost promovat automat din așteptare.')).toBeDefined();
    expect(screen.queryByText(/a ieșit din lista de așteptare/)).toBeNull();
  });
});

describe('Participanți — o corectură de email se vede în „Activitate recentă”', () => {
  it.each([
    ['readus_in_asteptare', 'Ion Creangă e din nou pe lista de așteptare, la rândul lui vechi · ion@exemplu.ro'],
    ['nereadus_in_asteptare', 'Ion Creangă nu s-a întors pe lista de așteptare, fiindcă e plină · ion@exemplu.ro'],
  ])('%s', async (tip, text) => {
    api.current!.listAdminEvents.mockResolvedValue([
      { id: tip, created_at: '2026-10-13T09:00:00Z', tip, detaliu: { nume: 'Ion Creangă', email: 'ion@exemplu.ro' } },
    ]);
    await randeaza();

    await waitFor(() =>
      expect(document.querySelector('[data-css~="admin-activity-item"]')?.textContent).toContain(text)
    );
  });
});
