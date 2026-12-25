import { own, type Server } from "./mcp.ts";

/**
 * Autorizarea la o marcă: OAuth 2.0 cu PKCE. Aici nu e niciodată parola aplicației, deci poate sta în bază.
 */
export type Client = {
  client_id: string;
  redirect_uri: string;
  authorize: string;
  token: string;
  /** Lipsește la marca la care accesul se retrage altfel. */
  revoke?: string;
};
export type Tokens = { access: string; refresh: string; expires: number };

/** Marca a refuzat accesul păstrat: omul trebuie să se conecteze din nou. */
export class Refused extends Error {}

const base64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
export const random = () => base64url(crypto.getRandomValues(new Uint8Array(32)));

/** Aplicația se înregistrează singură, o dată pentru fiecare adresă de întoarcere, și nu primește o parolă. */
export async function register(request: typeof fetch, server: Server, redirect_uri: string): Promise<Client> {
  const signal = AbortSignal.timeout(15000);
  const found = await request(server.discovery, { signal });
  if (!found.ok) throw new Error("discovery");
  const metadata = await found.json();
  const endpoints = [
    metadata.registration_endpoint,
    metadata.authorization_endpoint,
    metadata.token_endpoint,
    metadata.revocation_endpoint,
  ];
  if (!endpoints.every((url) => typeof url === "string" && own(server, url))) throw new Error("discovery");
  const response = await request(endpoints[0], {
    method: "POST",
    signal,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      client_name: "Run + Lift",
      redirect_uris: [redirect_uri],
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
    }),
  });
  const { client_id } = response.ok ? await response.json() : {};
  if (typeof client_id !== "string") throw new Error("registration_" + response.status);
  return { client_id, redirect_uri, authorize: endpoints[1], token: endpoints[2], revoke: endpoints[3] };
}

export async function authorizeUrl(client: Client, scope: string | undefined, state: string, verifier: string) {
  const challenge = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
  const url = new URL(client.authorize);
  for (
    const [name, value] of Object.entries({
      response_type: "code",
      client_id: client.client_id,
      redirect_uri: client.redirect_uri,
      state,
      code_challenge: base64url(challenge),
      code_challenge_method: "S256",
      ...(scope ? { scope } : {}),
    })
  ) url.searchParams.set(name, value);
  return url.href;
}

async function grant(request: typeof fetch, client: Client, body: Record<string, string>, now: number) {
  const response = await request(client.token, {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(15000),
    body: new URLSearchParams({ client_id: client.client_id, ...body }),
  });
  if (response.status === 400 || response.status === 401) throw new Refused();
  if (!response.ok) throw new Error("token_" + response.status);
  const result = await response.json();
  const refresh = result.refresh_token ?? body.refresh_token;
  if (typeof result.access_token !== "string" || typeof refresh !== "string") throw new Error("token_shape");
  return { access: result.access_token, refresh, expires: now + Number(result.expires_in ?? 0) * 1000 } satisfies Tokens;
}

/** `secret`: parola aplicației, la marca ce dă una. */
export type Secret = { client_secret?: string };
export const exchangeCode = (request: typeof fetch, client: Client, secret: Secret, code: string, verifier: string, now: number) =>
  grant(request, client, {
    ...secret,
    grant_type: "authorization_code",
    code,
    redirect_uri: client.redirect_uri,
    code_verifier: verifier,
  }, now);

export const refresh = (request: typeof fetch, client: Client, secret: Secret, tokens: Tokens, now: number) =>
  grant(request, client, { ...secret, grant_type: "refresh_token", refresh_token: tokens.refresh }, now);

/** Retragerea accesului la marcă. Datele noastre sunt deja șterse, deci un eșec nu le ține în viață. */
export async function revoke(request: typeof fetch, client: Client, tokens: Tokens) {
  const results = await Promise.allSettled([tokens.refresh, tokens.access].map(async (token) => {
    const response = await request(client.revoke!, {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(8000),
      body: new URLSearchParams({ client_id: client.client_id, token }),
    });
    await response.body?.cancel();
    return response.ok;
  }));
  return results.every((result) => result.status === "fulfilled" && result.value);
}
