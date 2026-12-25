import { allBrands } from "./brands.ts";
import { handler } from "./handler.ts";
import { receiver } from "./push.ts";
import { type Sealer, sealer } from "./seal.ts";

const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const url = Deno.env.get("SUPABASE_URL")!;

async function rpc(name: string, body: object) {
  const response = await fetch(url + "/rest/v1/rpc/" + name, {
    method: "POST",
    headers: {
      apikey: key,
      Authorization: "Bearer " + key,
      "Content-Profile": "runlift",
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error("database_" + response.status);
  return response.json();
}

/** Cheia o creează și o ține baza, în Vault. Aici rămâne doar în memorie, cât trăiește funcția. */
let box: Sealer | undefined;

const log = (line: string) => console.error(line);
const env = (name: string) => Deno.env.get(name);
const site = handler({
  brands: allBrands(env),
  sealer: async () => box ??= await sealer(await rpc("watch_key", {}) ?? ""),
  request: fetch,
  now: Date.now,
  log,
  exchange: (session, action, data = {}) => rpc("watch_exchange", { p_token: session, p_action: action, p_data: data }),
});
const garmin = receiver({
  secret: env("GARMIN_PUSH_SECRET"),
  push: (person, action, data = {}) => rpc("watch_push", { p_person: person, p_action: action, p_data: data }),
  log,
});

Deno.serve((incoming) => {
  // Adresa dată numai lui Garmin: `…/watch-coros/garmin/<secret>`.
  const given = new URL(incoming.url).pathname.match(/\/garmin\/([^/]+)$/)?.[1];
  return given ? garmin(incoming, given) : site(incoming);
});
