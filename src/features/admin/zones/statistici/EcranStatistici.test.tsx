import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, within } from '@testing-library/react';
import { FurnizorSesiuneAdmin } from '../../data/adminSession';
import { EcranStatistici } from './EcranStatistici';
import { dateSala } from '../../../../../tests/support/builders/sala';
import type { SalaDate } from '../antrenamente/api';

const sala = vi.hoisted(() => ({ incarcaSala: vi.fn() }));
vi.mock('../antrenamente/api', async (orig) => ({ ...(await orig<typeof import('../antrenamente/api')>()), ...sala }));
const ev = vi.hoisted(() => ({ listEditions: vi.fn(), listRegistrations: vi.fn() }));
vi.mock('../evenimente/api', async (orig) => ({ ...(await orig<typeof import('../evenimente/api')>()), ...ev }));

const randeaza = () =>
  render(
    <FurnizorSesiuneAdmin token="tok" onAuthError={() => false} showToast={vi.fn()}>
      <EcranStatistici />
    </FurnizorSesiuneAdmin>
  );

const cifra = (eticheta: string) =>
  screen.getByText(eticheta, { selector: 'dt' }).parentElement?.querySelector('dd')?.textContent;

const inscris = (editie: number, email: string) => ({ id: email + editie, created_at: '', nume: email, telefon: '', email, echipa: '', editie, dezabonat_la: null });

/** Trei antrenamente ținute: marți 1 sep (2 oameni), joi 3 sep (1), marți 6 oct (1, din builder). */
const date = (): SalaDate => {
  const d = dateSala();
  d.antrenamente.push(
    { id: 'a1', session_date: '2026-09-01', starts_at: '06:30', location: 'Parc', status: 'done', poll_sent: true },
    { id: 'a2', session_date: '2026-09-03', starts_at: '06:30', location: 'Parc', status: 'done', poll_sent: true },
  );
  d.raspunsuri.push(
    { session_id: 'a1', member_id: 'ana', response: 'yes', is_first_training: true, responded_at: 'x' },
    { session_id: 'a1', member_id: 'ion', response: 'yes', is_first_training: true, responded_at: 'x' },
    { session_id: 'a2', member_id: 'ana', response: 'yes', is_first_training: false, responded_at: 'x' },
  );
  return d;
};

beforeEach(() => {
  localStorage.clear();
  sala.incarcaSala.mockReset().mockResolvedValue(date());
  ev.listEditions.mockReset().mockResolvedValue([{ editie: 1 }, { editie: 2 }]);
  ev.listRegistrations.mockReset().mockImplementation(async (_t: string, editie: number) =>
    editie === 1 ? [inscris(1, 'a@x'), inscris(1, 'b@x')] : [inscris(2, 'a@x')]);
});
afterEach(cleanup);

describe('Statistici', () => {
  it('arată grupul și edițiile, cu revenirile', async () => {
    randeaza();
    await screen.findByText('Lună de lună, în parc');
    expect(cifra('antrenamente în parc')).toBe('3');
    expect(cifra('oameni diferiți la antrenamente')).toBe('3');
    await screen.findByText('Ediția 1 · record');
    expect(cifra('oameni la evenimente')).toBe('2');
    expect(cifra('au venit la cel puțin două ediții')).toBe('1');
    expect(screen.getByText(/„Au venit” rămâne gol/)).toBeTruthy();
    expect(ev.listRegistrations).toHaveBeenCalledTimes(2);
  });

  it('filtrele de zi, perioadă și ediție schimbă cifrele pe loc, iar Resetează le scoate', async () => {
    randeaza();
    await screen.findByText('Ediția 1 · record');
    fireEvent.click(within(screen.getByRole('group', { name: 'Zilele antrenamentelor' })).getByRole('button', { name: 'Jo' }));
    expect(cifra('antrenamente în parc')).toBe('1');
    fireEvent.click(within(screen.getByRole('group', { name: 'Zilele antrenamentelor' })).getByRole('button', { name: 'Jo' }));
    fireEvent.change(screen.getByLabelText('Perioada'), { target: { value: 'alta' } });
    fireEvent.change(screen.getByLabelText('De la'), { target: { value: '2026-10-01' } });
    expect(cifra('antrenamente în parc')).toBe('1');
    fireEvent.click(within(screen.getByRole('group', { name: 'Edițiile' })).getByRole('button', { name: '2' }));
    expect(cifra('oameni la evenimente')).toBe('1');
    expect(screen.queryByText(/^Ediția 1/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Resetează filtrele (2)' }));
    expect(cifra('antrenamente în parc')).toBe('3');
  });

  it('organizatorii intră doar la cerere', async () => {
    const d = date();
    d.raspunsuri.push({ session_id: 'a1', member_id: 'roma', response: 'yes', is_first_training: false, responded_at: 'x' });
    sala.incarcaSala.mockResolvedValue(d);
    randeaza();
    await screen.findByText('Lună de lună, în parc');
    expect(cifra('oameni diferiți la antrenamente')).toBe('3');
    fireEvent.click(screen.getByLabelText('Include organizatorii'));
    expect(cifra('oameni diferiți la antrenamente')).toBe('4');
  });

  it('graficul își schimbă măsura și gruparea; o bară deschide antrenamentele ei', async () => {
    randeaza();
    await screen.findByText('Lună de lună, în parc');
    fireEvent.change(screen.getByLabelText('Arată'), { target: { value: 'oameni' } });
    const grafic = screen.getByRole('list', { name: 'Oameni diferiți, pe perioade' });
    fireEvent.click(within(grafic).getByRole('listitem', { name: /^sep 26: 2 oameni diferiți/ }));
    expect(screen.getByRole('heading', { name: 'sep 26: 2 antrenamente, 2 oameni diferiți, 2 noi' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Pe săptămâni' }));
    expect(screen.getByText('Săptămână de săptămână, în parc')).toBeTruthy();
    expect(within(screen.getByRole('list', { name: 'Oameni diferiți, pe perioade' })).getAllByRole('listitem')).toHaveLength(6);
  });

  it('secțiunile ascunse și filtrele se păstrează la redeschidere', async () => {
    const { unmount } = randeaza();
    await screen.findByText('Cei mai constanți în parc');
    fireEvent.click(screen.getByRole('button', { name: 'Personalizează' }));
    fireEvent.click(screen.getByLabelText('Cei mai constanți'));
    fireEvent.change(screen.getByLabelText('Membri'), { target: { value: 'activi' } });
    expect(screen.queryByText('Cei mai constanți în parc')).toBeNull();
    unmount();
    randeaza();
    await screen.findByText('Lună de lună, în parc');
    expect(screen.queryByText('Cei mai constanți în parc')).toBeNull();
    expect((screen.getByLabelText('Membri') as HTMLSelectElement).value).toBe('activi');
  });

  it('spune când edițiile nu se pot încărca, fără să ascundă grupul', async () => {
    ev.listEditions.mockRejectedValue(new Error('x'));
    randeaza();
    await screen.findByText('Nu s-au putut încărca edițiile.');
    expect(screen.getByText('Lună de lună, în parc')).toBeTruthy();
  });
});
