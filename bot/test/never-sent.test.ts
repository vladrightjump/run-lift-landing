import assert from "node:assert/strict";
import dns, { type LookupAddress } from "node:dns";
import { once } from "node:events";
import { createServer as createHttpServer } from "node:http";
import { createServer as createTcpServer, type AddressInfo, type Server, type Socket } from "node:net";
import { afterEach, beforeEach, mock, test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { alertAdmins } from "../src/lib/notify.js";

// fetch cel adevărat, mutat de la Telegram pe adrese locale sau rezervate: erorile
// sunt cele pe care le dă Node, nu unele inventate. Nimic nu pleacă din mașină.
const realFetch = globalThis.fetch;
const realTimeout = AbortSignal.timeout.bind(AbortSignal);
const realIds = process.env.TELEGRAM_ADMIN_CHAT_IDS;
const realToken = process.env.TELEGRAM_BOT_TOKEN;
const LOCAL: LookupAddress[] = [{ address: "127.0.0.1", family: 4 }];
let servers: Server[] = [];
let sockets: Socket[] = [];

beforeEach(() => {
  process.env.TELEGRAM_ADMIN_CHAT_IDS = "17";
  process.env.TELEGRAM_BOT_TOKEN = "fake-token";
  mock.method(console, "error", () => {});
  // Cele 10 secunde ale unei trimiteri, scurtate.
  mock.method(AbortSignal, "timeout", () => realTimeout(1000));
});

afterEach(() => {
  mock.restoreAll();
  globalThis.fetch = realFetch;
  process.env.TELEGRAM_ADMIN_CHAT_IDS = realIds;
  process.env.TELEGRAM_BOT_TOKEN = realToken;
  for (const socket of sockets) socket.destroy();
  for (const server of servers) server.close();
  servers = [];
  sockets = [];
});

// Numele .invalid nu există în DNS: fără răspunsul de aici, cererea n-are unde pleca.
function sendTo(origin: string, addresses: LookupAddress[], delayMs = 0): void {
  mock.method(dns, "lookup", (_host: string, options: { all?: boolean }, done: (...args: unknown[]) => void) => {
    setTimeout(() => options.all ? done(null, addresses) : done(null, addresses[0].address, addresses[0].family), delayMs);
  });
  globalThis.fetch = (input, init) => realFetch(String(input).replace("https://api.telegram.org", origin), init);
}

async function listen(server: Server): Promise<number> {
  servers.push(server);
  server.on("connection", (socket) => sockets.push(socket));
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return (server.address() as AddressInfo).port;
}

async function closedPort(): Promise<number> {
  const port = await listen(createTcpServer());
  servers.pop()?.close();
  return port;
}

test("conexiune refuzată pe IPv4 și IPv6: alerta n-a plecat", async () => {
  sendTo(`https://telegram.invalid:${await closedPort()}`, [...LOCAL, { address: "::1", family: 6 }]);
  assert.equal(await alertAdmins("probă"), false);
});

test("nicio adresă nu răspunde: alerta n-a plecat", async () => {
  sendTo("https://telegram.invalid", [{ address: "192.0.2.1", family: 4 }, { address: "2001:db8::1", family: 6 }]);
  assert.equal(await alertAdmins("probă"), false);
});

test("conexiunea nu se deschide până expiră trimiterea: alerta n-a plecat", async () => {
  // Serverul primește TCP-ul și tace, deci TLS-ul nu se încheie niciodată.
  const port = await listen(createTcpServer());
  sendTo(`https://telegram.invalid:${port}`, LOCAL);
  assert.equal(await alertAdmins("probă"), false);
});

test("conexiunea cade înainte să se deschidă: alerta n-a plecat", async () => {
  const port = await listen(createTcpServer((socket) => socket.once("data", () => socket.destroy())));
  sendTo(`https://telegram.invalid:${port}`, LOCAL);
  assert.equal(await alertAdmins("probă"), false);
});

test("o conexiune deschisă prea târziu nu mai trimite alerta", async () => {
  let received = 0;
  const port = await listen(createHttpServer((_, response) => { received += 1; response.end(); }));
  sendTo(`http://telegram.invalid:${port}`, LOCAL, 1500);
  assert.equal(await alertAdmins("probă"), false);
  await sleep(1000);
  assert.equal(received, 0);
});

test("cererea a plecat și răspunsul nu vine: alerta contează ca dată", async () => {
  let received = 0;
  const port = await listen(createHttpServer((request) => { request.resume().on("end", () => { received += 1; }); }));
  sendTo(`http://telegram.invalid:${port}`, LOCAL);
  assert.equal(await alertAdmins("probă"), true);
  assert.equal(received, 1);
});

test("cererea a plecat și conexiunea cade: alerta contează ca dată", async () => {
  const port = await listen(createHttpServer((request) => { request.resume().on("end", () => request.socket.destroy()); }));
  sendTo(`http://telegram.invalid:${port}`, LOCAL);
  assert.equal(await alertAdmins("probă"), true);
});
