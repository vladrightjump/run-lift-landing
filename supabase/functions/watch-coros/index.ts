import { handler } from "./handler.ts";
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

Deno.serve(handler({
  sealer: async () => box ??= await sealer(await rpc("watch_key", {}) ?? ""),
  request: fetch,
  now: Date.now,
  log: (line) => console.error(line),
  exchange: (session, action, data = {}) => rpc("watch_exchange", { p_token: session, p_action: action, p_data: data }),
}));
