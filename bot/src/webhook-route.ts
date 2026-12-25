import { createHash, timingSafeEqual } from "node:crypto";
import express, { type RequestHandler } from "express";
import type { TgUpdate } from "./webhook.js";

const MAX_BODY = "256kb";

// The secret is checked before the body is read, so an unauthenticated request
// never makes the server buffer or parse anything. A transient processing
// failure (handler returns false) gets 500 so Telegram redelivers the update.
export function webhookRoute(
  secret: string | undefined,
  handle: (update: TgUpdate) => Promise<boolean>,
  onUpdate: () => void,
): RequestHandler[] {
  const digest = (value: string) => createHash("sha256").update(value).digest();
  const expected = secret ? digest(secret) : undefined;
  const authenticate: RequestHandler = (req, res, next) => {
    const received = req.header("x-telegram-bot-api-secret-token");
    if (!expected || !received || !timingSafeEqual(expected, digest(received))) {
      res.status(401).json({ ok: false });
      return;
    }
    next();
  };
  const handleRequest: RequestHandler = async (req, res) => {
    onUpdate();
    const ok = await handle(req.body as TgUpdate);
    if (!ok) {
      res.status(500).json({ ok: false });
      return;
    }
    res.json({ ok: true });
  };
  return [authenticate, express.json({ limit: MAX_BODY }), handleRequest];
}
