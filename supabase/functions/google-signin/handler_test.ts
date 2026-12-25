import { generateKeyPair, SignJWT } from 'npm:jose@6.3.1';
import { handler } from './handler.ts';

const client = 'test.apps.googleusercontent.com';
const nonce = crypto.randomUUID();
const { publicKey, privateKey } = await generateKeyPair('RS256');
const claims = {
  sub: '123', email: 'member@gmail.com', email_verified: true, nonce: 'member-' + nonce,
  iss: 'https://accounts.google.com', aud: client, iat: Math.floor(Date.now()/1000), exp: Math.floor(Date.now()/1000)+300,
};
const sign = (changes = {}, key = privateKey) => new SignJWT({ ...claims, ...changes })
  .setProtectedHeader({ alg: 'RS256' }).sign(key);
const request = (credential: string, kind = 'member', origin = 'https://runlift.md') =>
  new Request('https://example.org', { method:'POST', headers:{origin,'content-type':'application/json'},
    body:JSON.stringify({credential,kind,nonce,subject:'ignored'}) });

Deno.test('verifies fresh Google proof for the requested role before exchanging it', async () => {
  let calls = 0;
  const run = handler(client, async args => {
    if (args.p_subject !== claims.sub || args.p_email !== claims.email || args.p_nonce !== nonce) throw Error();
    calls++;
    return { token:'test' };
  }, async () => publicKey);
  const other = await generateKeyPair('RS256');
  const good = await sign();
  for (const bad of [request('bad'), request(good,'admin'), request(good,'member','https://example.org'),
    request(await sign({}, other.privateKey)), ...await Promise.all([
      {iss:'wrong'}, {aud:'wrong'}, {azp:'wrong'}, {email_verified:false}, {nonce:'bad'}, {exp:1},
      {iat:claims.iat-600}, {email:'member@outside.test'},
    ].map(async changes => request(await sign(changes))))]) {
    if ((await run(bad)).ok || calls) throw Error('accepted invalid identity');
  }
  for (const valid of [request(good),request(await sign({nonce:'admin-'+nonce}),'admin')]) {
    const res = await run(valid);
    if (!res.ok || (await res.json()).token !== 'test') throw Error('rejected signed proof');
  }
  if (calls !== 2) throw Error('unexpected exchanges');
  const old = await run(request(good, 'member', 'https://parktraining.fit'));
  if (!old.ok || old.headers.get('access-control-allow-origin') !== 'https://parktraining.fit') throw Error('old address refused');
});
