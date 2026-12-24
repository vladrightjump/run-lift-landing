import { createRef } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { AdaugaEmail } from './AdaugaEmail';
import type { Portal } from '../../../shared/lib/member';

vi.mock('../../../shared/lib/memberLogin', async (original) => ({
  ...(await original<typeof import('../../../shared/lib/memberLogin')>()),
  attachEmail: vi.fn(async () => ({ sent: true })),
}));

afterEach(() => vi.clearAllMocks());

it('după trimiterea adresei, cursorul rămâne în câmp, gata pentru cod', async () => {
  render(<AdaugaEmail member={{ user_id: 'membru' } as Portal} update={vi.fn()} sectiune={createRef()} />);
  const adresa = screen.getByLabelText('Adresa de email');
  adresa.focus();
  fireEvent.change(adresa, { target: { value: 'ana@example.com' } });
  fireEvent.submit(adresa.closest('form')!);

  const cod = await screen.findByLabelText('Cod din email');
  expect(document.activeElement).toBe(cod);
});
