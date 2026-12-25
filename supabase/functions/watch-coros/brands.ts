import { collect } from "./collect.ts";
import { garmin } from "./garmin.ts";
import { openSession, type Server, type Session } from "./mcp.ts";
import { type Client, register, revoke, type Secret, type Tokens } from "./oauth.ts";
import { look } from "./suunto.ts";

/** Ce știe funcția despre o marcă. Restul drumului, de la acord la deconectare, e același la toate. */
export type Brand = {
  scope?: string;
  secret: Secret;
  /** Aplicația noastră la marcă, dată de ea dinainte. Fără ea, `register` cere una pe loc, iar baza o ține. */
  app?: (redirect_uri: string) => Client;
  register?: (request: typeof fetch, redirect_uri: string) => Promise<Client>;
  /** Cum îl numește marca pe om, când ea ne trimite datele. */
  person?: (request: typeof fetch, access: string) => Promise<string>;
  /** Zilele cerute, gata de salvat. Lipsește la marca ce le trimite singură. `log` primește ce a lipsit, fără date despre om. */
  read?: (request: typeof fetch, access: string, days: string[], log: (line: string) => void) => Promise<object>;
  leave: (request: typeof fetch, client: Client, tokens: Tokens, now: number) => Promise<boolean>;
};

/** Numai felul erorii: textul de la marcă poate conține date de sănătate. */
export const kind = (error: unknown) => error instanceof Error && /^[\w:]{1,60}$/.test(error.message) ? error.message : "failed";

/** O marcă al cărei server îl întrebăm noi, cu accesul dat de om. */
const asked = (server: Server, scope: string, read: (session: Session, days: string[], log: (line: string) => void) => Promise<object>): Brand => ({
  scope,
  secret: {},
  register: (request, redirect_uri) => register(request, server, redirect_uri),
  read: async (request, access, days, log) => read(await openSession(server, access, request), days, log),
  leave: revoke,
});

/** Garmin apare numai când funcția are datele aplicației, primite odată cu aprobarea. */
export function allBrands(env: (name: string) => string | undefined) {
  const id = env("GARMIN_CLIENT_ID"), secret = env("GARMIN_CLIENT_SECRET");
  return new Map<string, Brand>([
    ["coros", asked(
      {
        domain: "coros.com",
        endpoint: "https://mcp.coros.com/mcp",
        discovery: "https://mcp.coros.com/.well-known/oauth-authorization-server",
      },
      "openid mcp.tools offline_access",
      ({ call }, days, log) => collect(call, days, (error) => log("skip " + kind(error))),
    )],
    ["suunto", asked(
      {
        domain: "suunto.com",
        endpoint: "https://mcp.suunto.com/open/mcp",
        discovery: "https://mcp.suunto.com/.well-known/oauth-authorization-server",
      },
      "mcp:tools",
      (session, _days, log) => look(session, log),
    )],
    ...(id && secret ? [["garmin", garmin(id, secret)] as const] : []),
  ]);
}
