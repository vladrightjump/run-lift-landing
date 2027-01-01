import { afterEach, expect, it } from 'vitest';
import { cleanup, configure, fireEvent, render, screen } from '@testing-library/react';
import { AdminDashboard } from '../../src/features/admin/pages/AdminDashboard';
import { RadacinaAdmin } from '../../src/features/admin';
import { createHandlers } from '../support/handlers';
import { participant } from '../support/builders/registrations';
import { configRow } from '../support/builders/config';
import { server } from '../support/vitest.setup';
import { adminPreviewData } from '../support/builders/preview';

// Primul test randează la rece tot backoffice-ul, după două cereri înlănțuite.
// Singur durează 0,1s, dar cu toată suita în paralel trece de implicitul de 1s
// al lui `findBy`. Limita de aici rămâne sub `testTimeout`, deci un ecran care nu
// se încarcă pică tot cu mesajul lui, nu cu un timeout de test.
configure({ asyncUtilTimeout: 10_000 });

afterEach(() => {
  cleanup();
  window.location.hash = '';
});

it('preview-ul păstrează probele indisponibile și comenzile botului reușite', async () => {
  server.use(...createHandlers(adminPreviewData()));
  window.location.hash = '#grup-bot';
  render(<RadacinaAdmin><AdminDashboard token="token-preview" onLogout={() => {}} onExpired={() => {}} /></RadacinaAdmin>);
  expect(await screen.findByText('Configurarea probelor nu este disponibilă. Verifică migrarea bazei de date și reîncarcă pagina.')).toBeTruthy();
  expect(screen.queryByLabelText('Username-ul botului')).toBeNull();
  fireEvent.click(await screen.findByRole('button', { name: 'Trimite sondajul acum' }));
  fireEvent.click(screen.getByRole('button', { name: /^Trimite$/ }));
  expect(await screen.findByText('Sondajul apare în grup în cel mult un minut.')).toBeTruthy();
});

it('dashboardul citește participantul prin handler-ele Supabase comune', async () => {
  server.use(...createHandlers({
    admin_list_registrations: [participant({ id: 'r1', nume: 'Ana Popescu', email: 'ana@exemplu.ro' })],
    admin_get_event_config: [configRow()],
  }));
  window.location.hash = '#participanti';
  render(<RadacinaAdmin><AdminDashboard token="token-test" onLogout={() => {}} onExpired={() => {}} /></RadacinaAdmin>);
  expect(await screen.findByText('Ana Popescu')).toBeTruthy();
});
