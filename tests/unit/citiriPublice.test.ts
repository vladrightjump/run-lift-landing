import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { fetchWeeklyWorkouts } from '../../src/features/antrenament/data/api';
import { fetchTrainingReels } from '../../src/features/reels/data/api';
import { fetchPublicConfig } from '../../src/shared/lib/publicConfig';
import { SUPABASE } from '../../src/shared/lib/config';
import { SubmitHttpError } from '../../src/shared/lib/errors';

/**
 * Cele trei citiri publice trimit aceeași cerere și pică la fel.
 *
 * Paginile deosebesc „n-am putut întreba" de „nu e nimic": dacă un apel picat
 * ar deveni o listă goală, programul ar dispărea fără mesaj, iar configul stricat
 * ar trece drept ediție nepublicată.
 */
const CITIRI = [
  { rpc: 'public_weekly_workouts', citeste: fetchWeeklyWorkouts },
  { rpc: 'public_training_reels', citeste: fetchTrainingReels },
  { rpc: 'public_config', citeste: fetchPublicConfig },
];

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe.each(CITIRI)('citirea $rpc', ({ rpc, citeste }) => {
  it('trimite cererea cu cheia publică, schema și semnalul de oprire', async () => {
    fetchMock.mockResolvedValueOnce(new Response('[]'));
    const { signal } = new AbortController();
    await citeste(signal);
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith(`${SUPABASE.url}/rest/v1/rpc/${rpc}`, {
      method: 'POST',
      headers: {
        apikey: SUPABASE.publishableKey,
        'Content-Type': 'application/json',
        'Content-Profile': SUPABASE.schema,
      },
      body: '{}',
      signal,
    });
  });

  it('un refuz al serverului ajunge la pagină cu statusul și textul lui', async () => {
    fetchMock.mockResolvedValueOnce(new Response('invalid_token', { status: 503 }));
    const eroare = await citeste().catch((e: unknown) => e);
    expect(eroare).toBeInstanceOf(SubmitHttpError);
    expect(eroare).toMatchObject({ status: 503, message: 'Supabase 503: invalid_token' });
  });

  it('un răspuns care nu e JSON e o eroare, nu o listă goală', async () => {
    fetchMock.mockResolvedValueOnce(new Response('<html>'));
    await expect(citeste()).rejects.toBeInstanceOf(SyntaxError);
  });

  it('rețeaua căzută rămâne o eroare de rețea', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await expect(citeste()).rejects.toBeInstanceOf(TypeError);
  });
});
