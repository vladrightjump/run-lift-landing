import { AsyncLocalStorage } from "node:async_hooks";
import { subscribe } from "node:diagnostics_channel";

// Tells whether a send surely never left the bot. Two signs: fetch failed while
// connecting, or it made a request whose headers were never written (the send's
// time limit ran out before the connection opened, or opening it failed). undici,
// the client behind fetch, publishes both steps; an aborted request is not
// written later, when its connection does open.
type Cause = { code?: string; syscall?: string; errors?: Cause[] };
type Attempt = { headersWritten?: boolean; cause?: Cause };

const current = new AsyncLocalStorage<Attempt>();
const attempts = new WeakMap<object, Attempt>();

subscribe("undici:request:create", (message) => {
  const attempt = current.getStore();
  if (!attempt) return;
  attempt.headersWritten = false; // a retry after a rate limit starts over
  attempts.set((message as { request: object }).request, attempt);
});
subscribe("undici:client:sendHeaders", (message) => {
  const attempt = attempts.get((message as { request: object }).request);
  if (attempt) attempt.headersWritten = true;
});

// The syscall, not the code, says when it failed: ETIMEDOUT or EHOSTUNREACH also
// come from an open connection. With several addresses, every try must say so.
function failedWhileConnecting(cause?: Cause): boolean {
  if (cause?.errors) return cause.errors.every(failedWhileConnecting);
  return cause?.syscall === "connect" || cause?.syscall === "getaddrinfo";
}

export function watchSend<T>(send: () => Promise<T>) {
  const attempt: Attempt = {};
  return {
    send: () => current.run(attempt, send).catch((error: { cause?: Cause }) => {
      attempt.cause = error.cause;
      throw error;
    }),
    // Asked only after send() has failed.
    neverSent: () => attempt.headersWritten === false || failedWhileConnecting(attempt.cause),
  };
}
