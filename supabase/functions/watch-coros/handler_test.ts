import * as fixtures from "./fixtures.ts";
import { allBrands } from "./brands.ts";
import { handler } from "./handler.ts";
import { sealer } from "./seal.ts";
import { describe } from "./suunto.ts";

const session = "00000000-0000-4000-8000-000000000001";
const box = await sealer(btoa("k".repeat(32)));
const NOW = Date.parse("2026-03-04T08:00:00Z");
const check = (ok: boolean, what: string) => { if (!ok) throw new Error(what); };

/** Baza și serverul mărcii, cu ce au primit. */
function world(options: { suunto?: boolean; before?: boolean; elsewhere?: boolean; expires?: number; refuse?: boolean; closed?: boolean; text?: string; revokeFails?: boolean; noPerformance?: boolean; down?: string } = {}) {
  const calls: [string, Record<string, unknown>][] = [];
  const tools: string[] = [];
  const posts: URLSearchParams[] = [];
  const authorized: string[] = [];
  const logs: string[] = [];
  let client: unknown = null, verifier: unknown;
  const provider = options.suunto ? "suunto" : "coros";
  const host = options.suunto ? "https://mcp.suunto.com" : "https://mcpeu.coros.com", oauth = host + "/oauth2/";
  const request = (async (input: string, init: RequestInit = {}) => {
    const url = String(input);
    if (url.includes(".well-known")) {
      check(new URL(url).hostname === `mcp.${provider}.com`, "altă marcă: " + url);
      return Response.json({
        registration_endpoint: (options.elsewhere ? "https://suunto.com.alt-site.test" : host) + "/connect/register",
        authorization_endpoint: oauth + "authorize", token_endpoint: oauth + "token", revocation_endpoint: oauth + "revoke",
      });
    }
    if (url.endsWith("/connect/register")) return Response.json({ client_id: "aplicatia" });
    if (url === oauth + "token") {
      posts.push(init.body as URLSearchParams);
      return options.refuse ? Response.json({ error: "invalid_grant" }, { status: 400 })
        : Response.json({ access_token: "acces-nou", refresh_token: "reimprospatare-noua", expires_in: 2592000 });
    }
    if (url === oauth + "revoke") {
      posts.push(init.body as URLSearchParams);
      return new Response(null, { status: options.revokeFails ? 500 : 200 });
    }
    if (url === "https://mcp.coros.com/mcp") return new Response(null, { status: 307, headers: { location: "https://mcpeu.coros.com/mcp" } });
    check(url === (options.suunto ? host + "/open/mcp" : host + "/mcp"), "adresă neașteptată: " + url);
    authorized.push(new Headers(init.headers).get("authorization")!);
    const { id, method, params } = JSON.parse(init.body as string);
    if (id === undefined) return new Response(null, { status: 202 });
    const answer = (result: object) => new Response(`event: message\ndata: ${JSON.stringify({ jsonrpc: "2.0", id, result })}\n\n`, {
      headers: { "content-type": "text/event-stream", "mcp-session-id": "sesiune" },
    });
    if (method === "initialize") return answer({});
    if (method === "tools/list") return answer({ tools: options.suunto && [{ name: "somn", annotations: { readOnlyHint: true } }, { name: "plan" }] });
    tools.push(params.name);
    const day = String(params.arguments.startDate).replace(/(\d{4})(\d{2})(\d{2})/, "$1-$2-$3");
    const { section, endDate } = params.arguments;
    const performance: Record<string, string> = {
      queryEvoLab: section === "recovery" ? fixtures.recovery : endDate ? fixtures.evoLab : fixtures.fitness,
      queryActivitySummary: fixtures.summary, queryActivityLapData: fixtures.laps,
    };
    if (options.down === params.name) return new Response("Ana, puls 61", { status: 503 });
    if (options.noPerformance && params.name in performance) return answer({ isError: true, content: [{ type: "text", text: "Ana, puls 61" }] });
    const text = options.text ?? performance[params.name] ?? ({
      querySportRecords: fixtures.workouts, querySleepOverview: fixtures.sleep, querySleepStages: fixtures.stages,
      querySleepHrv: fixtures.hrv, queryDailyHealthData: fixtures.daily, queryHeartRateTimeSeries: fixtures.heart(day),
    } as Record<string, string>)[params.name];
    return answer({ content: [{ type: "text", text: JSON.stringify(text) }] });
  }) as typeof fetch;

  const run = handler({
    brands: allBrands(() => undefined), request, now: () => NOW, sealer: () => Promise.resolve(box), log: (line) => { logs.push(line); },
    async exchange(token, action, data = {}) {
      check(token === session, "altă sesiune");
      calls.push([action, data as Record<string, unknown>]);
      const given = data as Record<string, unknown>;
      if (action === "client") { client = given.client ?? client; return { client }; }
      if (action === "start") { verifier = given.verifier; return options.closed ? { error: "closed" } : { ok: true }; }
      if (action === "take") return { provider, verifier, consent_at: "2026-03-04T07:59:00Z", consent_version: "v1" };
      const link = { client: { client_id: "aplicatia", token: oauth + "token", revoke: oauth + "revoke" },
        tokens: await box.seal({ access: "acces-vechi", refresh: "reimprospatare-veche", expires: options.expires ?? NOW + 20 * 86400000 }) };
      if (action === "link") return { ok: true, ...(options.before ? { before: { ...link, provider } } : {}) };
      if (action === "claim") return { ...link, provider, lock: "lacat", days: ["2026-03-02", "2026-03-03"] };
      if (action === "disconnect") return { ...link, provider };
      return action === "save" ? { left: 7 } : { ok: true };
    },
  });
  const send = async (body: object, origin = "https://runlift.md") => {
    const response = await run(new Request("https://functie.test", {
      method: "POST", headers: { origin, "content-type": "application/json" }, body: JSON.stringify({ session, ...body }),
    }));
    return { status: response.status, body: await response.json() };
  };
  return { send, calls, tools, posts, authorized, logs, done: (action: string) => calls.filter(([name]) => name === action).map(([, data]) => data) };
}

Deno.test("conectarea: PKCE, verificatorul și tokenurile ajung în bază numai criptate", async () => {
  const w = world();
  const { body } = await w.send({ action: "start", consent: "v1" });
  const url = new URL(body.url);
  check(url.searchParams.get("redirect_uri") === "https://runlift.md/cont", "adresa de întoarcere");
  const old = await world().send({ action: "start", consent: "v1" }, "https://parktraining.fit");
  check(old.status === 200, "adresa veche");
  check(url.searchParams.get("code_challenge_method") === "S256" && !body.url.includes("verifier"), "PKCE");
  check(url.searchParams.get("state") === w.done("start")[0].state, "starea");
  check((await w.send({ action: "finish", code: "cod", state: "stare" })).body.linked === true, "legat");
  const verifier = w.posts[0].get("code_verifier")!;
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
  const challenge = btoa(String.fromCharCode(...hash)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
  check(url.searchParams.get("code_challenge") === challenge, "verificatorul nu corespunde");
  const link = w.done("link")[0];
  check(link.consent_at === "2026-03-04T07:59:00Z" && !JSON.stringify(w.calls).includes("acces-nou"), "token în clar");
  check((await box.open<{ access: string }>(link.tokens as string)).access === "acces-nou", "tokenul salvat");
  check((await world({ closed: true }).send({ action: "start", consent: "v1" })).status === 403, "acces închis");
});

Deno.test("Suunto: adresa, permisiunea și aplicația lui, iar o marcă închisă nu e întrebată nimic", async () => {
  const w = world({ suunto: true, before: true });
  const url = new URL((await w.send({ action: "start", consent: "v1", provider: "suunto" })).body.url);
  check(url.origin === "https://mcp.suunto.com" && url.searchParams.get("scope") === "mcp:tools", "adresa: " + url);
  check([...w.done("start"), ...w.done("client")].every((data) => data.provider === "suunto"), "marca din bază");
  await w.send({ action: "finish", code: "cod", state: "stare" });
  check(w.done("link")[0].provider === "suunto", "marca legată");
  check(w.posts.slice(1).map((body) => body.get("token")).join() === "reimprospatare-veche,acces-vechi", "accesul de dinainte rămâne deschis");
  const closed = world({ suunto: true, closed: true });
  check((await closed.send({ action: "start", consent: "v1", provider: "suunto" })).body.error === "closed" && !closed.done("client").length, "marca închisă");
  check((await world({ suunto: true, elsewhere: true }).send({ action: "start", consent: "v1", provider: "suunto" })).status === 502, "alt domeniu");
  check((await world().send({ action: "start", consent: "v1", provider: "constructor" })).status === 400, "marcă necunoscută");
});

Deno.test("Suunto: până știm forma datelor, citirea notează doar uneltele și nu salvează nimic", async () => {
  const w = world({ suunto: true });
  check((await w.send({ action: "sync" })).status === 502 && !w.done("save").length && w.done("release").length === 1, "salvat");
  // „plan” nu spune că doar citește, deci nu e întrebat.
  check(w.tools.join() === "somn", "unelte: " + w.tools.join());
  check(w.logs.map((line) => line.split(" ").slice(1, 4).join(" ")).join() === 'suunto tool {"name":"somn","annotations":{"readOnlyHint":true}},suunto tool {"name":"plan"},suunto answer somn,sync suunto_unread', w.logs.join("|"));
  const json = describe('{"nights":[{"date":"2026-12-24","deep":95.5,"note":"Ana, prost"},{}],"empty":null}');
  check(json === '{"nights":[{"date":"9999-99-99","deep":"99.9","note":"aaa, aaaaa"}],"empty":null}', json);
  check(describe("Sleep 24: 7 h Ana\nAna a dormit 7 ore") === '["Sleep 99: 9 a aaa","aaa a aaaaaa 9 aaa"]', describe("Sleep 24: 7 h Ana\nAna a dormit 7 ore"));
});

Deno.test("citirea urmează regiunea, cheamă doar unelte de citire și salvează zilele cerute", async () => {
  const w = world();
  check((await w.send({ action: "sync" })).body.left === 7, "zile rămase");
  check(new Set(w.authorized).size === 1 && w.authorized[0] === "Bearer acces-vechi", "autorizarea se pierde la redirecționare");
  check(w.tools.every((name) => name.startsWith("query")), "unealtă care scrie");
  const saved = w.done("save")[0] as { days: Record<string, unknown>[]; workouts: Record<string, unknown>[] };
  check(saved.days.length === 2 && saved.days[0].sleep === null && saved.days[1].hrv === 61 && saved.days[1].resting === 51, "zilele");
  const heart = saved.workouts[0].heart as number[];
  check(saved.workouts.length === 2 && heart.length === 62 && heart[0] === 150 && heart[61] === 60, "pulsul antrenamentului");
  check(!JSON.stringify(saved).includes("Parc"), "locul nu se păstrează");
  const { fitness } = w.done("save")[0] as { fitness: Record<string, number> };
  const stats = saved.days[1].stats as Record<string, number>, details = saved.workouts[0].details as { kcal: number; laps: object[] };
  check(fitness.k5 === 1450 && stats.kcal === 1020 && stats.load7 === 61 && stats.recovery === 64, "cifrele zilei");
  check(details.kcal === 1010 && details.laps.length === 3, "fișa antrenamentului");
  check(w.posts.length === 0, "reîmprospătare fără nevoie");
});

Deno.test("tokenul reînnoit se salvează înainte de citire; accesul refuzat închide legătura", async () => {
  const w = world({ expires: NOW + 3600000 });
  await w.send({ action: "sync" });
  check(w.calls.map(([name]) => name).join() === "claim,tokens,save", "ordinea");
  check(w.authorized[0] === "Bearer acces-nou" && w.posts[0].get("refresh_token") === "reimprospatare-veche", "tokenul nou");
  const refused = world({ expires: 0, refuse: true });
  const { status, body } = await refused.send({ action: "sync" });
  check(status === 409 && body.error === "lost" && refused.done("lost").length === 1, "pierdut");
});

Deno.test("un format necunoscut eliberează lacătul, nu salvează nimic și nu ajunge în jurnal", async () => {
  const w = world({ text: "Ana, puls 61" });
  check((await w.send({ action: "sync" })).status === 502, "eroarea");
  check(w.done("save").length === 0 && w.done("release").length === 1, "lacătul");
  check(/^watch-coros sync format:\w+$/.test(w.logs[0]), "jurnalul: " + w.logs[0]);
});

Deno.test("fără date de performanță, zilele se salvează la fel, iar jurnalul spune doar ce a lipsit", async () => {
  const w = world({ noPerformance: true });
  check((await w.send({ action: "sync" })).body.left === 7, "salvarea");
  const saved = w.done("save")[0] as { fitness: unknown; days: Record<string, unknown>[]; workouts: Record<string, unknown>[] };
  check(saved.fitness === null && saved.days[1].hrv === 61 && saved.workouts.every(({ details }) => details === null), "ce lipsește");
  check(w.logs.length === 5 && w.logs.every((line) => /^watch-coros skip mcp_tool_\w+$/.test(line)), "jurnalul: " + w.logs.join());
});

Deno.test("un server căzut la jumătate nu lasă zile citite cu goluri", async () => {
  const w = world({ down: "queryActivitySummary" });
  check((await w.send({ action: "sync" })).status === 502, "statusul");
  check(w.done("save").length === 0 && w.done("release").length === 1, "nesalvat, lacătul liber");
  check(w.logs.join() === "watch-coros sync mcp_503", "jurnalul: " + w.logs.join());
});

Deno.test("acordul nou ajunge în bază cu versiunea lui", async () => {
  const w = world();
  check((await w.send({ action: "consent", consent: "v2" })).body.agreed === true, "răspunsul");
  check(w.done("consent")[0].consent === "v2", "versiunea");
  check((await w.send({ action: "consent" })).status === 400, "fără versiune");
});

Deno.test("deconectarea reușește și când marca nu răspunde", async () => {
  const w = world();
  check((await w.send({ action: "disconnect" })).body.disconnected === true && w.posts.length === 2, "retragerea");
  const broken = world({ revokeFails: true });
  check((await broken.send({ action: "disconnect" })).body.disconnected === true && broken.logs.length === 1, "eșecul");
});

Deno.test("refuză alte site-uri, sesiunile stricate și acțiunile necunoscute", async () => {
  const w = world();
  check((await w.send({ action: "sync" }, "https://alt.site")).status === 403, "originea");
  check((await w.send({ action: "sync", session: "x" })).status === 403, "sesiunea");
  check((await w.send({ action: "altceva" })).status === 400, "acțiunea");
  check(w.calls.length === 0, "a ajuns la bază");
});
