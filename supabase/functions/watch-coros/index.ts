import { handler } from "./handler.ts";
import { sealer } from "./seal.ts";

const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const url = Deno.env.get("SUPABASE_URL")!;

Deno.serve(handler({
  sealer: () => sealer(Deno.env.get("WATCH_TOKEN_KEY") ?? ""),
  request: fetch,
  now: Date.now,
  log: (line) => console.error(line),
  async exchange(session, action, data = {}) {
    const response = await fetch(url + "/rest/v1/rpc/watch_exchange", {
      method: "POST",
      headers: {
        apikey: key,
        Authorization: "Bearer " + key,
        "Content-Profile": "runlift",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ p_token: session, p_action: action, p_data: data }),
    });
    if (!response.ok) throw new Error("database_" + response.status);
    return response.json();
  },
}));
