import type { Session } from "./mcp.ts";

type Tool = { name: string; annotations?: { readOnlyHint?: boolean }; inputSchema?: { required?: string[] } };

/** Forma unui text, fără conținutul lui: „2026-12-25” devine „9999-99-99”. */
const mask = (text: string) => text.replace(/\d/g, "9").replace(/\p{L}/gu, "a").slice(0, 60);
/** Numele câmpurilor și forma valorilor. Dintr-o listă ajunge primul element. */
function shape(value: unknown): unknown {
  if (Array.isArray(value)) return value.length ? [shape(value[0])] : [];
  if (typeof value === "object" && value) return Object.fromEntries(Object.entries(value).map(([name, inside]) => [name.replace(/\d/g, "9"), shape(inside)]));
  return typeof value === "string" || typeof value === "number" ? mask(String(value)) : value;
}
export function describe(text: string) {
  try {
    return JSON.stringify(shape(JSON.parse(text)));
  } catch {
    // Text scris pentru oameni: rămâne numai ce stă înaintea celor două puncte.
    return JSON.stringify(text.split("\n").slice(0, 80).map((line) => {
      const [, label = "", rest = line] = line.match(/^([^:]{1,40}:)(.*)$/) ?? [];
      return label.replace(/\d/g, "9") + mask(rest);
    }));
  }
}

/**
 * Suunto nu publică numele uneltelor și forma răspunsurilor: le arată numai unui cont autentificat.
 * Până scriem citirea, jurnalul primește lista lor și forma celor care se pot întreba fără nimic în plus,
 * fără valori și fără cuvinte din răspuns. Întrebăm numai ce serverul declară că doar citește.
 */
export async function look({ call, tools }: Session, log: (line: string) => void): Promise<never> {
  const all = await tools() as Tool[];
  for (const tool of all) log("suunto tool " + JSON.stringify(tool).slice(0, 8000));
  await Promise.all(all.filter((tool) => tool.annotations?.readOnlyHint === true && !tool.inputSchema?.required?.length).map(async ({ name }) => {
    log(`suunto answer ${name} ` + await call(name, {}).then(describe, () => "failed").then((text) => text.slice(0, 8000)));
  }));
  throw new Error("suunto_unread");
}
