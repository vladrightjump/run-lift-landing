import { describe, it, expect } from 'vitest';
import { screen, waitFor, fireEvent } from '@testing-library/react';

import { rand, baraActiuni, confirma, randeaza, deschideGrupurile, camp, listEventConfig, restoreEventConfig } from './test-support';

describe('versiuni anterioare', () => {
  it('o versiune înlocuită poate fi readusă', async () => {
    listEventConfig.mockResolvedValue([
      rand(),
      rand({ id: 'veche', status: 'superseded', published_at: '2026-07-01T09:00:00Z' }),
    ]);
    randeaza();
    fireEvent.click(await screen.findByRole('button', { name: 'Revino la asta' }));
    await waitFor(() => expect(restoreEventConfig).toHaveBeenCalledWith('t', 'veche'));
  });

  describe('cu o ciornă deschisă', () => {
    const deschide = async () => {
      listEventConfig.mockResolvedValue([
        rand(),
        rand({ id: 'ciorna', status: 'draft', published_at: null }),
        rand({ id: 'veche', status: 'superseded', published_at: '2026-07-01T09:00:00Z' }),
      ]);
      randeaza();
      await screen.findByRole('button', { name: 'Renunță' });
      deschideGrupurile();
    };
    const revino = () => fireEvent.click(screen.getByRole('button', { name: 'Revino la asta' }));

    it('modificările nesalvate cer o confirmare, iar refuzul le păstrează', async () => {
      await deschide();
      fireEvent.change(camp('Numele evenimentului'), { target: { value: 'Altceva' } });
      confirma.mockReturnValue(false);
      revino();

      expect(confirma).toHaveBeenCalledTimes(1);
      expect(restoreEventConfig).not.toHaveBeenCalled();
      expect(camp('Numele evenimentului').value).toBe('Altceva');
      expect(baraActiuni().textContent).toContain('Nesalvat');
    });

    it('după confirmare, versiunea e readusă', async () => {
      await deschide();
      fireEvent.change(camp('Numele evenimentului'), { target: { value: 'Altceva' } });
      revino();
      await waitFor(() => expect(restoreEventConfig).toHaveBeenCalledWith('t', 'veche'));
    });

    it('fără modificări nesalvate nu întreabă nimic', async () => {
      await deschide();
      revino();
      await waitFor(() => expect(restoreEventConfig).toHaveBeenCalledWith('t', 'veche'));
      expect(confirma).not.toHaveBeenCalled();
    });
  });

  it('fără versiuni înlocuite, secțiunea nu apare', async () => {
    randeaza();
    await screen.findByText(/Nicio ciornă deschisă/);
    expect(screen.queryByText('Versiuni anterioare')).toBeNull();
  });
});
