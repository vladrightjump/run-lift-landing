import type { NetworkFixture } from '@msw/playwright';
import { createHandlers } from './handlers';

/** Aceleași RPC-uri și același transport pentru toate parcursurile adminului. */
export function installAdminResponses(network: NetworkFixture, responses: Record<string, unknown>) {
  network.use(...createHandlers({
    // Parcursurile vechi lăsau aceste resurse goale când nu le configurau.
    admin_sala_rezumat: null,
    admin_trial_data: null,
    ...responses,
  }));
}
