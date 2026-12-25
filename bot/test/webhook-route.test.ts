import assert from "node:assert/strict";
import { once } from "node:events";
import { test } from "node:test";
import type { AddressInfo } from "node:net";
import express from "express";
import { webhookRoute } from "../src/webhook-route.js";

const SECRET = "s3cret-token";
const HEADER = "x-telegram-bot-api-secret-token";

async function serve(secret: string | undefined, result: boolean) {
  const calls: unknown[] = [];
  let received = 0;
  const app = express();
  app.post("/telegram/webhook", ...webhookRoute(secret, async (update) => { calls.push(update); return result; }, () => { received++; }));
  const server = app.listen(0);
  await once(server, "listening");
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/telegram/webhook`;
  const post = (body: string, secretHeader?: string) => fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", ...(secretHeader === undefined ? {} : { [HEADER]: secretHeader }) },
    body,
  });
  return { calls, received: () => received, post, close: () => server.close() };
}

const small = JSON.stringify({ update_id: 1 });
const big = JSON.stringify({ update_id: 1, pad: "x".repeat(300 * 1024) });

test("a request without the secret header is rejected before the handler", async () => {
  const s = await serve(SECRET, true);
  try {
    assert.equal((await s.post(small)).status, 401);
    assert.equal(s.calls.length, 0);
  } finally { s.close(); }
});

test("a wrong secret, of the same or a different length, is rejected", async () => {
  const s = await serve(SECRET, true);
  try {
    assert.equal((await s.post(small, "x".repeat(SECRET.length))).status, 401);
    assert.equal((await s.post(small, "short")).status, 401);
    assert.equal(s.calls.length, 0);
  } finally { s.close(); }
});

test("a body over 256 KB with the right secret gets 413 and is not handled", async () => {
  const s = await serve(SECRET, true);
  try {
    assert.equal((await s.post(big, SECRET)).status, 413);
    assert.equal(s.calls.length, 0);
  } finally { s.close(); }
});

test("the secret is checked before the body size", async () => {
  const s = await serve(SECRET, true);
  try {
    assert.equal((await s.post(big, "wrong")).status, 401);
    assert.equal(s.calls.length, 0);
  } finally { s.close(); }
});

test("a handled update returns 200 and reports the update received", async () => {
  const s = await serve(SECRET, true);
  try {
    const res = await s.post(small, SECRET);
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { ok: true });
    assert.deepEqual(s.calls, [{ update_id: 1 }]);
    assert.equal(s.received(), 1);
  } finally { s.close(); }
});

test("a handler failure returns 500 so Telegram retries", async () => {
  const s = await serve(SECRET, false);
  try {
    assert.equal((await s.post(small, SECRET)).status, 500);
  } finally { s.close(); }
});

test("without a configured secret every request is rejected", async () => {
  for (const secret of [undefined, ""]) {
    const s = await serve(secret, true);
    try {
      assert.equal((await s.post(small)).status, 401);
      assert.equal((await s.post(small, "")).status, 401);
      assert.equal(s.calls.length, 0);
    } finally { s.close(); }
  }
});
