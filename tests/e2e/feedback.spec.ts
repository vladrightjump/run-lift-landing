import { HttpResponse } from 'msw';
import { test, expect } from '../support/playwright';
import { installAdminResponses } from '../support/admin';
import { dateFeedback } from '../support/builders/feedback';
import { obiectiv, omCuObiective } from '../support/builders/member';
import { dateSala, membruSala } from '../support/builders/sala';
import { rpcHandler } from '../support/handlers';
import type { InvitatieFeedback } from '../../src/features/admin/zones/antrenamente/feedbackApi';

const sugestie = 'Mi-ar plăcea mai multe ieșiri de grup.';
type Cerere = {
  p_token: string; p_request: string; p_member_id: string | null;
  p_message?: string; p_expected_telegram_user_id?: number;
};

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('runlift_admin_token', 'token-e2e'));
});

test('agregă feedbackul pe perioadă și trimite în grup doar după confirmare', async ({ page, network }) => {
  const cereri: Cerere[] = [];
  installAdminResponses(network, {
    admin_sala_feedback_dashboard: ({ p_days }: { p_days: number }) => dateFeedback({
      total: p_days === 90 ? 5 : 2,
      feelings: p_days === 90 ? [3, 1, 1, 0] : [1, 1, 0, 0],
      topics: [2, 1, 0, 0, 0, 0],
      comment_count: 1,
      comments: [{ comment: sugestie, submitted_on: '2026-10-06' }],
      invites: cereri.map((c): InvitatieFeedback => ({
        id: c.p_request, member_id: null, recipient: 'Grupul din parc',
        status: 'sent', result: 'telegram_accepted', created_at: '2026-10-07T10:00:00Z',
      })),
    }),
    admin_sala_feedback_invite: (cerere: Cerere) => {
      cereri.push(cerere);
      return cerere.p_request;
    },
  });
  await page.goto('/admin#grup-feedback');
  await expect(page.getByText('100%', { exact: true })).toBeVisible();
  await expect(page.getByText(sugestie)).toBeVisible();
  await expect(page.getByText('Fără nume')).toBeVisible();
  await page.getByRole('button', { name: '90 de zile' }).click();
  await expect(page.getByRole('button', { name: '90 de zile' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('80%', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Cere feedback' }).click();
  const dialog = page.getByRole('dialog', { name: 'Cere feedback în Telegram' });
  await expect(dialog.getByRole('radio', { name: 'Tot grupul' })).toBeChecked();
  await dialog.getByRole('button', { name: 'Previzualizează' }).click();
  await expect(dialog.getByText('Grupul din parc')).toBeVisible();
  await expect(dialog.getByText('Mesaj în grup', { exact: false })).toBeVisible();
  expect(cereri).toHaveLength(0);
  await dialog.getByRole('button', { name: 'Înapoi' }).click();
  await expect(dialog.getByRole('button', { name: 'Previzualizează' })).toBeFocused();
  await dialog.getByRole('button', { name: 'Previzualizează' }).click();
  await dialog.getByRole('button', { name: 'Trimite invitația' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('region', { name: 'Invitații recente' }).getByText('Trimisă', { exact: true })).toBeVisible();
  expect(cereri).toEqual([{ p_token: 'token-e2e', p_request: expect.any(String), p_member_id: null }]);
});

test('previzualizează și reîncearcă mesajul personalizat pentru un membru pe mobil', async ({ page, network }) => {
  const cereri: Cerere[] = [];
  const invitatii = new Map<string, InvitatieFeedback>();
  const mesaj = 'Salut, Ana!\nCum ți s-au părut intervalele de joi?';
  const mesajNou = 'Salut, Ana!\nCe ai schimba la încălzire?';
  const membri = [
    membruSala('ana', { telegram_user_id: 31, telegram_username: 'ana_run', telegram_membership: 'in_group', bot_dm_enabled: true, join_date: '2026-10-06' }),
    membruSala('ion', { telegram_user_id: 32, telegram_membership: 'in_group', bot_dm_enabled: true }),
    membruSala('maria', { telegram_user_id: 33, telegram_membership: 'in_group' }),
    membruSala('fost', { telegram_user_id: 34, telegram_membership: 'left', bot_dm_enabled: true }),
  ];
  installAdminResponses(network, {
    admin_sala_date: dateSala({ membri }),
    admin_sala_feedback_dashboard: () => dateFeedback({ invites: [...invitatii.values()] }),
  });
  network.use(rpcHandler('admin_sala_feedback_invite', async ({ request }) => {
    const cerere = await request.json() as Cerere;
    cereri.push(cerere);
    invitatii.set(cerere.p_request, {
      id: cerere.p_request, member_id: cerere.p_member_id, recipient: 'Ana', status: 'pending',
      result: null, created_at: '2026-10-07T10:00:00Z',
    });
    if (cereri.length <= 2) return HttpResponse.json({ code: 'PGRST000' }, { status: 504 });
    return HttpResponse.json(cerere.p_request);
  }));
  await page.setViewportSize({ width: 375, height: 720 });
  await page.goto('/admin#grup-feedback');
  await page.getByRole('button', { name: 'Cere feedback' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('radio', { name: 'Un membru' }).check();
  const membriSelect = dialog.getByRole('combobox');
  await expect(membriSelect.getByRole('option')).toHaveText(['Alege un membru', 'Ana (@ana_run)', 'Ion']);
  await expect(dialog.getByRole('button', { name: 'Previzualizează' })).toBeDisabled();
  await membriSelect.selectOption('ana');
  const textPersonalizat = dialog.getByRole('textbox', { name: 'Mesaj personalizat (opțional)' });
  await textPersonalizat.fill('  ' + mesaj + '\n');
  await dialog.getByRole('button', { name: 'Previzualizează' }).click();
  await expect(dialog.getByText('Ana', { exact: true })).toBeVisible();
  await expect(dialog.getByText('Mesaj privat', { exact: false })).toBeVisible();
  await expect(dialog.getByText(mesaj)).toBeVisible();
  await expect(dialog.getByText('Dă feedback')).toBeVisible();
  expect(cereri).toHaveLength(0);
  await dialog.getByRole('button', { name: 'Trimite invitația' }).click();
  await expect(dialog.getByRole('alert')).toContainText('Poți reîncerca aceeași invitație');
  const pending = await page.evaluate(() => Object.entries(sessionStorage)
    .filter(([key]) => key.startsWith('runlift_feedback_pending:')));
  expect(pending).toEqual([[expect.stringMatching(/^runlift_feedback_pending:ana:31:sha256:[\da-f]{64}$/), cereri[0].p_request]]);
  await dialog.getByRole('button', { name: 'Înapoi' }).click();
  await expect(textPersonalizat).toHaveValue('  ' + mesaj + '\n');
  await textPersonalizat.fill(mesajNou);
  await dialog.getByRole('button', { name: 'Previzualizează' }).click();
  await dialog.getByRole('button', { name: 'Trimite invitația' }).click();
  await expect(dialog.getByRole('alert')).toContainText('Poți reîncerca aceeași invitație');
  expect(cereri[1].p_request).not.toBe(cereri[0].p_request);
  expect(cereri[1].p_message).toBe(mesajNou);
  await dialog.getByRole('button', { name: 'Înapoi' }).click();
  await textPersonalizat.fill(mesaj);
  await dialog.getByRole('button', { name: 'Previzualizează' }).click();
  await dialog.getByRole('button', { name: 'Trimite invitația' }).click();
  await expect(dialog).toBeHidden();
  expect(cereri[2]).toEqual(cereri[0]);

  await page.reload();
  await page.getByRole('button', { name: 'Cere feedback' }).click();
  await dialog.getByRole('radio', { name: 'Un membru' }).check();
  await membriSelect.selectOption('ana');
  await textPersonalizat.fill(mesajNou);
  await dialog.getByRole('button', { name: 'Previzualizează' }).click();
  await dialog.getByRole('button', { name: 'Trimite invitația' }).click();
  await expect(dialog).toBeHidden();
  const istoric = page.getByRole('region', { name: 'Invitații recente' });
  await expect(istoric.getByText('În coadă', { exact: true })).toHaveCount(2);
  await expect(istoric.getByRole('listitem')).toHaveCount(2);
  expect(cereri).toHaveLength(4);
  expect(cereri[0]).toMatchObject({ p_token: 'token-e2e', p_member_id: 'ana', p_message: mesaj, p_expected_telegram_user_id: 31 });
  expect(cereri[3]).toEqual(cereri[1]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);

  await page.getByRole('button', { name: 'Cere feedback' }).click();
  await dialog.getByRole('radio', { name: 'Un membru' }).check();
  await membriSelect.selectOption('ana');
  await dialog.getByRole('button', { name: 'Previzualizează' }).click();
  await dialog.getByRole('button', { name: 'Trimite invitația' }).click();
  await expect(istoric.getByRole('listitem')).toHaveCount(3);
  expect(cereri).toHaveLength(5);
  expect(cereri[4]).toEqual({ p_token: 'token-e2e', p_member_id: 'ana', p_request: expect.any(String) });
});

test('cere confirmarea noului cont Telegram dacă legătura s-a schimbat după previzualizare', async ({ page, network }) => {
  let cont = { id: 31, utilizator: 'ana_vechi' };
  const cereri: Cerere[] = [];
  installAdminResponses(network, {
    admin_sala_date: () => dateSala({ membri: [membruSala('ana', {
      telegram_user_id: cont.id, telegram_username: cont.utilizator, telegram_membership: 'in_group', bot_dm_enabled: true,
    })] }),
    admin_sala_feedback_dashboard: dateFeedback(),
  });
  network.use(rpcHandler('admin_sala_feedback_invite', async ({ request }) => {
    const cerere = await request.json() as Cerere;
    cereri.push(cerere);
    if (cerere.p_expected_telegram_user_id !== cont.id) {
      return HttpResponse.json({ message: 'invite_recipient_changed' }, { status: 400 });
    }
    return HttpResponse.json(cerere.p_request);
  }));
  await page.goto('/admin#grup-feedback');
  await page.getByRole('button', { name: 'Cere feedback' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('radio', { name: 'Un membru' }).check();
  const membri = dialog.getByRole('combobox');
  const mesaj = 'Salut, Ana! Poți lăsa feedback despre antrenament?';
  const text = dialog.getByRole('textbox', { name: 'Mesaj personalizat (opțional)' });
  await membri.selectOption({ label: 'Ana (@ana_vechi)' });
  await text.fill(mesaj);
  await dialog.getByRole('button', { name: 'Previzualizează' }).click();
  await expect(dialog.getByText('@ana_vechi', { exact: false })).toBeVisible();
  cont = { id: 44, utilizator: 'ana_actual' };
  const trimite = dialog.getByRole('button', { name: 'Trimite invitația' });
  await trimite.click();
  await expect(dialog.getByRole('alert')).toContainText('Contul Telegram al membrului s-a schimbat');
  await expect(trimite).toBeDisabled();
  await dialog.getByRole('button', { name: 'Înapoi' }).click();
  await expect(membri).toHaveValue('');
  await membri.selectOption({ label: 'Ana (@ana_actual)' });
  await expect(text).toHaveValue('');
  await text.fill(mesaj);
  await dialog.getByRole('button', { name: 'Previzualizează' }).click();
  await expect(dialog.getByText('@ana_actual', { exact: false })).toBeVisible();
  await trimite.click();
  await expect(dialog).toBeHidden();
  expect(cereri.map(cerere => cerere.p_expected_telegram_user_id)).toEqual([31, 44]);
  expect(cereri[0].p_request).not.toBe(cereri[1].p_request);
});

test('profilul separă obiectivul și participarea de sugestiile anonime', async ({ page, network }) => {
  installAdminResponses(network, {
    admin_sala_feedback_profile: { display_name: 'Maria', training_goal: null },
    admin_goals: [omCuObiective([obiectiv('g1', 'Primii 5 km fără pauză', { reply: 'Începe cu 3 km', reply_by: 'Vlad', reply_to: 'Primii 5 km fără pauză', replied_at: '2026-10-06T09:00:00Z' })], { member_id: 'maria' })],
    admin_sala_feedback_dashboard: dateFeedback({ comments: [{ comment: sugestie, submitted_on: '2026-10-06' }] }),
  });
  await page.goto('/admin#grup-membri');
  await page.getByRole('button', { name: 'Profil pentru Maria' }).click();
  const profil = page.getByRole('dialog', { name: 'Profil membru' });
  await expect(profil.getByText('Primii 5 km fără pauză')).toBeVisible();
  await expect(profil.getByText('Vlad: Începe cu 3 km')).toBeVisible();
  await expect(profil.getByText('Răspunsuri înregistrate')).toBeVisible();
  await expect(profil.getByRole('table').getByRole('row', { name: /6 oct.*Vine/ })).toBeVisible();
  await expect(profil.getByText(sugestie)).toHaveCount(0);
});
