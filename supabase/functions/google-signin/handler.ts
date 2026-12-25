import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'npm:jose@6.3.1';

const keys = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'));
// Adresa veche rămâne permisă pentru paginile deschise înainte de mutare.
const origins = ['https://runlift.md', 'https://parktraining.fit'];
const headersFor = (origin: string) => ({
  'Access-Control-Allow-Origin': origin,
  Vary: 'Origin',
  'Access-Control-Allow-Headers': 'content-type, apikey',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'no-store',
});
type Identity = { p_kind: string; p_nonce: string; p_subject: string; p_email: string };

export function handler(client: string, exchange: (args: Identity) => Promise<unknown>, getKey: JWTVerifyGetKey = keys) {
  return async (request: Request) => {
    const origin = request.headers.get('origin') ?? '';
    const known = origins.includes(origin);
    const headers = headersFor(known ? origin : origins[0]);
    const fail = (status: number) => Response.json({ error: 'signin_failed' }, { headers, status });
    if (!known) return fail(403);
    if (request.method === 'OPTIONS') return new Response(null, { headers, status: 204 });
    if (request.method !== 'POST' || !request.headers.get('content-type')?.startsWith('application/json')) return fail(400);
    if (!client) return fail(503);
    let identity: Identity;
    try {
      const { credential, kind, nonce } = await request.json();
      if (!['admin', 'member'].includes(kind) || typeof credential !== 'string' || credential.length > 8192 ||
          typeof nonce !== 'string' || !/^[a-f0-9-]{36}$/.test(nonce)) return fail(400);
      const { payload } = await jwtVerify(credential, getKey, {
        algorithms: ['RS256'], audience: client, issuer: ['https://accounts.google.com', 'accounts.google.com'],
        maxTokenAge: '5m', requiredClaims: ['sub', 'exp', 'iat', 'email', 'nonce'],
      });
      if (payload.nonce !== kind + '-' + nonce || !payload.sub || typeof payload.email !== 'string'
        || payload.email_verified !== true || (payload.azp && payload.azp !== client)) return fail(401);
      // Member event history depends on current control of the mailbox.
      if (kind === 'member' && !payload.email.endsWith('@gmail.com') && !payload.hd) {
        return Response.json({ error: 'mailbox' }, { status: 403, headers });
      }
      identity = { p_kind: kind, p_subject: payload.sub, p_email: payload.email, p_nonce: nonce };
    } catch {
      return fail(401);
    }
    try {
      const result = await exchange(identity);
      return result ? Response.json(result, { headers }) : fail(401);
    } catch {
      return fail(503);
    }
  };
}
