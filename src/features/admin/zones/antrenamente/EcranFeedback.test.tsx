import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { HttpResponse } from 'msw';
import { expect, it, vi } from 'vitest';
import { dateFeedback } from '../../../../../tests/support/builders/feedback';
import { dateSala, membruSala } from '../../../../../tests/support/builders/sala';
import { rpcHandler } from '../../../../../tests/support/handlers';
import { server } from '../../../../../tests/support/vitest.setup';
import { FurnizorSesiuneAdmin } from '../../data/adminSession';
import { EcranFeedback } from './EcranFeedback';
import { incarcaProfilFeedback } from './feedbackApi';

const randeaza = () => {
  const showToast = vi.fn();
  render(
    <FurnizorSesiuneAdmin token="tok" onAuthError={() => false} showToast={showToast}>
      <EcranFeedback />
    </FurnizorSesiuneAdmin>
  );
  return showToast;
};

const butonInvitatie = () => screen.getByRole<HTMLButtonElement>('button', { name: 'Cere feedback' });

it('explică lipsa migrării fără a permite confirmarea și păstrează disponibil profilul local', async () => {
  const lipsa = () => HttpResponse.json({ code: 'PGRST202' }, { status: 404 });
  server.use(
    rpcHandler('admin_sala_feedback_dashboard', lipsa),
    rpcHandler('admin_sala_feedback_profile', lipsa),
  );
  randeaza();
  expect(await screen.findByText(/după aplicarea migrării bazei de date/)).toBeTruthy();
  expect(butonInvitatie().disabled).toBe(true);
  await expect(incarcaProfilFeedback('tok', 'ana')).resolves.toBe('migrare_lipsa');
});

it('poate reîncărca raportul după un răspuns invalid și schimbă perioada pe server', async () => {
  const raporteaza = vi.fn(async ({ request }: { request: Request }) => {
    const { p_days } = await request.json() as { p_days: number };
    const total = p_days === 30 ? 2 : 8;
    return HttpResponse.json(dateFeedback({
      total, feelings: [total - 1, 0, 1, 0], topics: [total, 1, 0, 0, 0, 0],
      comment_count: 1, comments: [{ comment: 'Mai multă tehnică', submitted_on: '2026-10-07' }],
    }));
  });
  server.use(
    rpcHandler('admin_sala_feedback_dashboard', () => HttpResponse.json({})),
  );
  randeaza();
  expect(await screen.findByText('Feedbackul nu a putut fi încărcat.')).toBeTruthy();
  server.use(rpcHandler('admin_sala_feedback_dashboard', raporteaza));
  fireEvent.click(screen.getByRole('button', { name: 'Reîncearcă' }));
  expect(await screen.findByText('50%', { exact: true })).toBeTruthy();
  expect(screen.getByText('Mai multă tehnică')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '90 de zile' }));
  expect(await screen.findByText('88%', { exact: true })).toBeTruthy();
  expect(raporteaza).toHaveBeenCalledTimes(2);
});

it('menține invitația privată la refuz, apoi actualizează istoricul după confirmare', async () => {
  let raport = dateFeedback();
  const trimite = vi.fn(async ({ request }: { request: Request }) => {
    const cerere = await request.json() as { p_request: string; p_member_id: string; p_message: string; p_expected_telegram_user_id: number };
    expect(cerere.p_member_id).toBe('ana');
    expect(cerere.p_message).toBe('Salut, Ana!\nCum ți s-au părut intervalele?');
    expect(cerere.p_expected_telegram_user_id).toBe(31);
    if (trimite.mock.calls.length === 1) {
      return HttpResponse.json({ message: 'invite_recipient_ineligible' }, { status: 400 });
    }
    raport = dateFeedback({ invites: [{
      id: cerere.p_request, member_id: 'ana', recipient: 'Ana', status: 'unconfirmed',
      result: 'delivery_unconfirmed', created_at: '2026-10-07T08:00:00Z',
    }] });
    return HttpResponse.json(cerere.p_request);
  });
  server.use(
    rpcHandler('admin_sala_date', () => HttpResponse.json(dateSala({ membri: [
      membruSala('ana', { bot_dm_enabled: true, telegram_user_id: 31 }),
      membruSala('ion', { bot_dm_enabled: true, join_date: '2026-08-07' }),
      membruSala('maria'),
    ] }))),
    rpcHandler('admin_sala_feedback_dashboard', () => HttpResponse.json(raport)),
    rpcHandler('admin_sala_feedback_invite', trimite),
  );
  const toast = randeaza();
  await screen.findByText('Nu există răspunsuri în perioada aleasă.');
  fireEvent.click(butonInvitatie());
  const dialog = within(screen.getByRole('dialog'));
  const previzualizeaza = () => dialog.getByRole('button', { name: 'Previzualizează' });
  expect(dialog.queryByRole('textbox', { name: /Mesaj personalizat/ })).toBeNull();
  fireEvent.click(previzualizeaza());
  fireEvent.click(dialog.getByRole('button', { name: 'Înapoi' }));
  expect(document.activeElement).toBe(previzualizeaza());
  fireEvent.click(dialog.getByRole('radio', { name: 'Un membru' }));
  await dialog.findByRole('option', { name: 'Ana' });
  expect(dialog.queryByRole('option', { name: 'Maria' })).toBeNull();
  fireEvent.change(dialog.getByRole('combobox'), { target: { value: 'ana' } });
  const text = dialog.getByRole('textbox', { name: /Mesaj personalizat/ });
  fireEvent.change(text, { target: { value: '😀'.repeat(601) } });
  expect((previzualizeaza() as HTMLButtonElement).disabled).toBe(true);
  fireEvent.change(text, { target: { value: '  Salut, Ana!\nCum ți s-au părut intervalele?  ' } });
  fireEvent.click(previzualizeaza());
  expect(dialog.getByText('Salut, Ana! Cum ți s-au părut intervalele?')).toBeTruthy();
  expect(dialog.getByText('Dă feedback')).toBeTruthy();
  expect(trimite).not.toHaveBeenCalled();
  const confirma = () => dialog.getByRole('button', { name: 'Trimite invitația' });
  fireEvent.click(confirma());
  expect((await dialog.findByRole('alert')).textContent).toContain('nu mai poate primi invitația');
  fireEvent.click(confirma());
  expect(await screen.findByText(/Livrare neconfirmată/)).toBeTruthy();
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(toast).toHaveBeenCalledWith(expect.objectContaining({ kind: 'success' }));
});
