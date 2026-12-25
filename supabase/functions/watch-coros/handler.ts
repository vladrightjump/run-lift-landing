import { collect } from "./collect.ts";
import { openSession, Unauthorized } from "./mcp.ts";
import { authorizeUrl, type Client, exchangeCode, random, refresh, Refused, register, revoke, type Tokens } from "./oauth.ts";
import type { Sealer } from "./seal.ts";

/**
 * Adresele site-ului. La mutarea pe alt domeniu se adaugă cea nouă, iar cea veche rămâne cât merge și site-ul de acolo.
 * Aplicația se înregistrează singură la COROS pentru fiecare adresă, iar ceasurile legate deja nu se pierd.
 */
const ORIGINS = ["https://runlift.md", "https://parktraining.fit"];
const headers = (origin: string) => ({
  "Access-Control-Allow-Origin": origin,
  "Vary": "Origin",
  "Access-Control-Allow-Headers": "content-type, apikey",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Cache-Control": "no-store",
});
const uuid = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const short = (value: unknown, max: number): value is string =>
  typeof value === "string" && value.length > 0 && value.length <= max;
/** Numai felul erorii: textul de la marcă poate conține date de sănătate. */
const kind = (error: unknown) => error instanceof Error && /^[\w:]{1,60}$/.test(error.message) ? error.message : "failed";
/** Reîmprospătăm din timp, cât accesul vechi încă merge. */
const EARLY = 86400000;

// deno-lint-ignore no-explicit-any
type Reply = Record<string, any>;
type Dependencies = {
  /** `runlift.watch_exchange`: verifică sesiunea la fiecare pas. */
  exchange: (session: string, action: string, data?: object) => Promise<Reply>;
  sealer: () => Promise<Sealer>;
  request: typeof fetch;
  now: () => number;
  log: (line: string) => void;
};

export function handler({ exchange, sealer, request, now, log }: Dependencies) {
  const reply = (body: object, status = 200) => Response.json(body, { status });
  const fail = (error: string, status = 400) => reply({ error }, status);

  async function start(session: string, consent: string, callback: string) {
    const box = await sealer();
    let { client, error } = await exchange(session, "client", { callback });
    if (error) return fail(error, 403);
    if (!client) ({ client } = await exchange(session, "client", { callback, client: await register(request, callback) }));
    const state = random(), verifier = random();
    const saved = await exchange(session, "start", { state, consent, verifier: await box.seal(verifier) });
    if (saved.error) return fail(saved.error, 403);
    return reply({ url: await authorizeUrl(client, state, verifier) });
  }

  async function finish(session: string, code: string, state: string, callback: string) {
    const box = await sealer();
    const taken = await exchange(session, "take", { state });
    if (taken.error) return fail(taken.error, 403);
    const { client } = await exchange(session, "client", { callback });
    const tokens = await exchangeCode(request, client, code, await box.open<string>(taken.verifier), now());
    const linked = await exchange(session, "link", {
      tokens: await box.seal(tokens),
      client,
      consent_at: taken.consent_at,
      consent_version: taken.consent_version,
    });
    return linked.error ? fail(linked.error, 403) : reply({ linked: true });
  }

  async function sync(session: string) {
    const claim = await exchange(session, "claim");
    if (claim.error) return fail(claim.error, claim.error === "session" ? 403 : 409);
    if (!claim.days.length) return reply({ left: 0 });
    const { lock, client } = claim;
    try {
      const box = await sealer();
      let tokens = await box.open<Tokens>(claim.tokens);
      const renew = async () => {
        tokens = await refresh(request, client, tokens, now());
        // Fiecare reîmprospătare o anulează pe cea dinainte, deci se salvează înaintea oricărui alt pas.
        await exchange(session, "tokens", { lock, tokens: await box.seal(tokens) });
      };
      if (tokens.expires - now() < EARLY) await renew();
      const call = await openSession(tokens.access, request).catch(async (error) => {
        if (!(error instanceof Unauthorized)) throw error;
        await renew();
        return openSession(tokens.access, request);
      });
      const saved = await exchange(session, "save", { lock, ...await collect(call, claim.days, (error) => log("watch-coros skip " + kind(error))) });
      return saved.error ? fail(saved.error, 409) : reply({ left: saved.left });
    } catch (error) {
      const lost = error instanceof Refused || error instanceof Unauthorized;
      await exchange(session, lost ? "lost" : "release", { lock });
      if (lost) return fail("lost", 409);
      throw error;
    }
  }

  /** Acordul la un text nou, pentru un ceas legat deja. */
  async function agree(session: string, consent: string) {
    const { error } = await exchange(session, "consent", { consent });
    return error ? fail(error, 403) : reply({ agreed: true });
  }

  async function disconnect(session: string) {
    // Întâi datele: ele nu depind de răspunsul mărcii.
    const { error, tokens, client } = await exchange(session, "disconnect");
    if (error) return fail(error, 403);
    let revoked = !tokens;
    if (tokens && client) {
      revoked = await sealer().then((box) => box.open<Tokens>(tokens)).then((open) => revoke(request, client as Client, open))
        .catch(() => false);
    }
    if (!revoked) log("watch-coros revoke failed");
    return reply({ disconnected: true });
  }

  async function answer(incoming: Request, callback: string) {
    if (incoming.method === "OPTIONS") return new Response(null, { status: 204 });
    if (
      incoming.method !== "POST" || !incoming.headers.get("content-type")?.startsWith("application/json") ||
      Number(incoming.headers.get("content-length")) > 8192
    ) return fail("invalid");
    let action = "";
    try {
      const body = await incoming.json();
      const { session, consent, code, state } = body;
      action = String(body.action);
      if (!short(session, 36) || !uuid.test(session)) return fail("session", 403);
      if (action === "start" && short(consent, 40)) return await start(session, consent, callback);
      if (action === "finish" && short(code, 4096) && short(state, 200)) return await finish(session, code, state, callback);
      if (action === "sync") return await sync(session);
      if (action === "consent" && short(consent, 40)) return await agree(session, consent);
      if (action === "disconnect") return await disconnect(session);
      return fail("invalid");
    } catch (error) {
      log(`watch-coros ${/^\w{1,20}$/.test(action) ? action : "?"} ${kind(error)}`);
      return error instanceof Refused ? fail("refused", 409) : fail("unavailable", 502);
    }
  }

  return async (incoming: Request) => {
    const origin = incoming.headers.get("origin") ?? "";
    if (!ORIGINS.includes(origin)) return fail("origin", 403);
    // Omul se întoarce de la COROS pe site-ul de pe care a plecat.
    const response = await answer(incoming, origin + "/cont");
    for (const [name, value] of Object.entries(headers(origin))) response.headers.set(name, value);
    return response;
  };
}
