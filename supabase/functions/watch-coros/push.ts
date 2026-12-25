import { deliveries } from "./garmin.ts";

type Dependencies = {
  /** Bucata secretă din adresa dată Garmin. Fără ea ușa e închisă. */
  secret: string | undefined;
  /** `runlift.watch_push`: scrie numai la omul cu acel id. */
  push: (person: string, action: "save" | "lost", data?: object) => Promise<unknown>;
  log: (line: string) => void;
};
const MAX = 50_000_000;

/** Comparația durează la fel oricâte litere ar fi nimerite. */
async function same(a: string, b: string) {
  const [x, y] = await Promise.all([a, b].map(async (text) => new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)))));
  return x.reduce((difference, byte, i) => difference | (byte ^ y[i]), 0) === 0;
}

/**
 * Ușa pentru Garmin. Documentația lui publică nu descrie o semnătură a pachetelor, deci adresa însăși e secretul.
 * Un răspuns de eroare îl face să trimită din nou, așa că îl primește numai când baza nu a salvat.
 */
export function receiver({ secret, push, log }: Dependencies) {
  return async (incoming: Request, given: string) => {
    if (!secret || !await same(given, secret)) return new Response(null, { status: 404 });
    const body = incoming.method === "POST" && !(Number(incoming.headers.get("content-length")) > MAX) && await incoming.json().catch(() => null);
    // Retrimis, ar fi la fel de mare sau de stricat.
    if (!body) log("watch-garmin unreadable");
    try {
      for (const [person, { days, workouts, lost }] of deliveries(body, (error) => log("watch-garmin skip " + (error as Error).message))) {
        if (days.length || workouts.length) await push(person, "save", { days, workouts });
        if (lost) await push(person, "lost");
      }
    } catch {
      log("watch-garmin save failed");
      return new Response(null, { status: 503 });
    }
    return new Response(null, { status: 200 });
  };
}
