/**
 * Legătura cu serverul COROS (MCP peste HTTP), cât ne trebuie: o sesiune și unelte de citire.
 *
 * Accesul dat de om permite și scrierea în contul lui, deci numele uneltelor vin dintr-o listă închisă.
 */
export type ReadTool =
  | "querySportRecords"
  | "querySleepOverview"
  | "querySleepStages"
  | "querySleepHrv"
  | "queryDailyHealthData"
  | "queryHeartRateTimeSeries"
  | "queryEvoLab"
  | "queryActivitySummary"
  | "queryActivityLapData";
export type Call = (tool: ReadTool, args: Record<string, string | number>) => Promise<string>;

export class Unauthorized extends Error {}
/** Unealta a răspuns, dar nu are ce da. */
export class ToolError extends Error {}

export const ownHost = (url: string) => {
  const { protocol, hostname } = new URL(url);
  return protocol === "https:" && hostname.endsWith(".coros.com");
};

const ENDPOINT = "https://mcp.coros.com/mcp";

export async function openSession(token: string, request: typeof fetch): Promise<Call> {
  let endpoint = ENDPOINT;
  let session: string | null = null;
  let id = 0;

  async function send(message: object): Promise<Response> {
    for (let hops = 0; hops < 3; hops++) {
      const response = await request(endpoint, {
        method: "POST",
        // Adresa comună trimite spre serverul regiunii. La o redirecționare automată, `fetch` ar
        // pierde antetul de autorizare, iar noi am trimite tokenul oriunde ni se spune.
        redirect: "manual",
        signal: AbortSignal.timeout(25000),
        headers: {
          Authorization: "Bearer " + token,
          "Content-Type": "application/json",
          Accept: "application/json, text/event-stream",
          "MCP-Protocol-Version": "2025-06-18",
          ...(session ? { "Mcp-Session-Id": session } : {}),
        },
        body: JSON.stringify({ jsonrpc: "2.0", ...message }),
      });
      if (response.status < 300 || response.status > 399) {
        if (response.status === 401) throw new Unauthorized();
        if (!response.ok) throw new Error("mcp_" + response.status);
        return response;
      }
      const next = new URL(response.headers.get("location") ?? "", endpoint).href;
      if (!ownHost(next)) throw new Error("mcp_redirect");
      endpoint = next;
    }
    throw new Error("mcp_redirect");
  }

  async function ask(method: string, params: object) {
    const mine = ++id;
    const response = await send({ id: mine, method, params });
    session = response.headers.get("mcp-session-id") ?? session;
    const body = await response.text();
    const messages = response.headers.get("content-type")?.includes("text/event-stream")
      ? body.split(/\r?\n\r?\n/).map((event) =>
        event.split(/\r?\n/).filter((line) => line.startsWith("data:")).map((line) => line.slice(5).trim()).join("\n")
      ).filter(Boolean)
      : [body];
    const answer = messages.map((text) => JSON.parse(text)).find((message) => message.id === mine);
    if (!answer?.result) throw new Error("mcp_answer");
    return answer.result;
  }

  await ask("initialize", {
    protocolVersion: "2025-06-18",
    capabilities: {},
    clientInfo: { name: "Run + Lift", version: "1.0.0" },
  });
  await (await send({ method: "notifications/initialized" })).body?.cancel();

  return async (tool, args) => {
    const result = await ask("tools/call", { name: tool, arguments: args });
    const text = result.content?.find((part: { type: string }) => part.type === "text")?.text;
    if (result.isError || typeof text !== "string") throw new ToolError("mcp_tool_" + tool);
    // Unele răspunsuri vin ca un șir JSON: cu ghilimele și `\n` scris.
    return text.startsWith('"') ? JSON.parse(text) : text;
  };
}
