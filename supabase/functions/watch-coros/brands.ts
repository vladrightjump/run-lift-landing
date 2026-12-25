import { collect } from "./collect.ts";
import type { Server, Session } from "./mcp.ts";
import { look } from "./suunto.ts";

/** O marcă de ceas al cărei server îl întrebăm noi, cu accesul dat de om. */
export type Brand = Server & {
  scope: string;
  /** Zilele cerute, gata de salvat. `log` primește ce a lipsit, fără date despre om. */
  read: (session: Session, days: string[], log: (line: string) => void) => Promise<object>;
};

/** Numai felul erorii: textul de la marcă poate conține date de sănătate. */
export const kind = (error: unknown) => error instanceof Error && /^[\w:]{1,60}$/.test(error.message) ? error.message : "failed";

export const brands = new Map<string, Brand>([
  ["coros", {
    domain: "coros.com",
    endpoint: "https://mcp.coros.com/mcp",
    discovery: "https://mcp.coros.com/.well-known/oauth-authorization-server",
    scope: "openid mcp.tools offline_access",
    read: ({ call }, days, log) => collect(call, days, (error) => log("skip " + kind(error))),
  }],
  ["suunto", {
    domain: "suunto.com",
    endpoint: "https://mcp.suunto.com/open/mcp",
    discovery: "https://mcp.suunto.com/.well-known/oauth-authorization-server",
    scope: "mcp:tools",
    read: (session, _days, log) => look(session, log),
  }],
]);
