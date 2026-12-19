import { describe, it, expect } from 'vitest';
import { server } from '../../../../../tests/support/vitest.setup';
import { functionResponse } from '../../../../../tests/support/handlers';
import { InvalidTokenError } from '../../../../shared/lib/rpc';
import { SubmitHttpError } from '../../../../shared/lib/errors';
import { AnuntError, previewAnunt, previewEmailHtml, replayEmail, sendBulkEmail } from './api';

/**
 * Previzualizarea unei ciorne de șablon, văzută din client.
 *
 * Funcția `send-email` se deployează de mână, site-ul la fuziune. Între cele
 * două, o funcție veche ignoră subiectul și textul trimise și randează
 * șablonul din bază — iar ecranul l-ar prezenta drept ciornă. Clientul cere
 * deci confirmarea explicită că s-a randat ciorna.
 */

let response: ReturnType<typeof functionResponse>;
const raspunde = (corp: unknown, status = 200) => {
  response = functionResponse('send-email', corp, status);
  server.use(response.handler);
};
const trimis = (): Record<string, unknown> => response.requests[0];

const PREVIZ = { html: '<p>x</p>', subiect: 'S', pentru: { email: 'a@b.ro', nume: 'A' } };


describe('previewEmailHtml', () => {
  it('fără ciornă, cere șablonul din bază și nu cere confirmare', async () => {
    raspunde(PREVIZ);
    await expect(previewEmailHtml('tok', 'confirmare')).resolves.toEqual(PREVIZ);
    expect(trimis()).toEqual({ mode: 'preview', token: 'tok', template: 'confirmare' });
  });

  it('cu ciornă, trimite subiectul și textul', async () => {
    raspunde({ ...PREVIZ, ciorna: true });
    await previewEmailHtml('tok', 'confirmare', {
      email: 'a@b.ro',
      ciorna: { subiect: 'Nou', text: 'Text nou' },
    });
    expect(trimis()).toMatchObject({ email: 'a@b.ro', subiect: 'Nou', text: 'Text nou' });
  });

  it('o funcție care n-a randat ciorna e o eroare, nu șablonul vechi prezentat drept ciornă', async () => {
    raspunde(PREVIZ);
    await expect(
      previewEmailHtml('tok', 'confirmare', { ciorna: { subiect: 'Nou', text: 'Text nou' } })
    ).rejects.toThrow('draft_not_rendered');
  });
});

describe('refuzurile lui `send-email`', () => {
  const APELURI: [string, () => Promise<unknown>][] = [
    ['trimiterea în masă', () => sendBulkEmail('tok', [{ to: 'a@b.ro', subject: 'S', text: 'T' }])],
    ['previzualizarea', () => previewEmailHtml('tok', 'confirmare')],
    ['anunțul', () => previewAnunt('tok')],
    ['rejucarea', () => replayEmail('tok', 'log-1')],
  ];

  it.each(APELURI)('%s: 401 închide sesiunea', async (_nume, cheama) => {
    raspunde({ error: 'invalid_token' }, 401);
    await expect(cheama()).rejects.toBeInstanceOf(InvalidTokenError);
  });

  it('celelalte refuzuri păstrează statusul și corpul', async () => {
    raspunde({ error: 'dezabonat' }, 409);
    const refuz = await replayEmail('tok', 'log-1').catch((e: unknown) => e);
    expect(refuz).toBeInstanceOf(SubmitHttpError);
    expect(refuz).toMatchObject({ status: 409 });
    expect(String((refuz as Error).message)).toContain('dezabonat');
  });

  it('anunțul își păstrează codul de refuz', async () => {
    raspunde({ error: 'fara_destinatari' }, 400);
    const refuz = await previewAnunt('tok').catch((e: unknown) => e);
    expect(refuz).toBeInstanceOf(AnuntError);
    expect(refuz).toMatchObject({ status: 400, cod: 'fara_destinatari' });
  });
});

describe('ce pleacă spre `send-email`', () => {
  it('trimiterea în masă poartă audiența, ediția și cheia', async () => {
    raspunde({ sent: 1, failed: 0 });
    const messages = [{ to: 'a@b.ro', subject: 'S', text: 'T' }];
    await sendBulkEmail('tok', messages, { audience: 'participanti', editie: 7, onceKey: 'k' });
    expect(trimis()).toEqual({
      mode: 'admin', token: 'tok', messages, audience: 'participanti', editie: 7, once_key: 'k',
    });
  });

  it('rejucarea trimite doar rândul din jurnal', async () => {
    raspunde({ sent: 1, failed: 0, mod: 'confirm' });
    await replayEmail('tok', 'log-1');
    expect(trimis()).toEqual({ mode: 'replay', token: 'tok', log_id: 'log-1' });
  });
});
