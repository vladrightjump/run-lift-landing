import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { FurnizorSesiuneAdmin } from '../../data/adminSession';
import { EcranStatistici } from './EcranStatistici';
import { dateSala } from '../../../../../tests/support/builders/sala';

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

beforeEach(() => {
  sala.incarcaSala.mockReset().mockResolvedValue(dateSala());
  ev.listEditions.mockReset().mockResolvedValue([{ editie: 1 }, { editie: 2 }]);
  ev.listRegistrations.mockReset().mockImplementation(async (_t: string, editie: number) =>
    editie === 1 ? [inscris(1, 'a@x'), inscris(1, 'b@x')] : [inscris(2, 'a@x')]);
});
afterEach(cleanup);

describe('Statistici', () => {
  it('arată grupul și edițiile, cu revenirile', async () => {
    randeaza();
    await screen.findByText('Lună de lună, în parc');
    expect(Number(cifra('antrenamente în parc'))).toBeGreaterThan(0);
    await screen.findByText('Ediția 1 · record');
    expect(cifra('oameni la evenimente')).toBe('2');
    expect(cifra('au revenit la încă o ediție')).toBe('1');
    expect(screen.getByText(/„Au venit” rămâne gol/)).toBeTruthy();
    expect(ev.listRegistrations).toHaveBeenCalledTimes(2);
  });

  it('comută graficul între medie și oameni diferiți', async () => {
    randeaza();
    await screen.findByText('Lună de lună, în parc');
    const oameni = screen.getByRole('button', { name: 'Oameni diferiți în lună' });
    fireEvent.click(oameni);
    expect(oameni.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('list', { name: /Oameni diferiți în lună, pe luni/ })).toBeTruthy();
  });

  it('spune când edițiile nu se pot încărca, fără să ascundă grupul', async () => {
    ev.listEditions.mockRejectedValue(new Error('x'));
    randeaza();
    await screen.findByText('Nu s-au putut încărca edițiile.');
    expect(screen.getByText('Lună de lună, în parc')).toBeTruthy();
  });
});
