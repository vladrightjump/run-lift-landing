import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer, type AddressInfo } from "node:net";
import { spawn } from "node:child_process";

// Express 5 dă eroarea de pornire callback-ului din `listen`, nu o mai aruncă.
// Dacă botul ar înghiți-o, ar rula fără webhook, iar Railway nu l-ar reporni.
test("botul se oprește cu eroare când portul e ocupat", async () => {
  const ocupat = createServer().listen(0);
  await once(ocupat, "listening");
  const bot = spawn(process.execPath, ["--import", "tsx", "src/index.ts"], {
    env: {
      PATH: process.env.PATH,
      PORT: String((ocupat.address() as AddressInfo).port),
      BOT_SCHEDULER: "off",
      SUPABASE_URL: "http://127.0.0.1:9",
      SUPABASE_SERVICE_ROLE_KEY: "ci-fara-cheie",
      // Goale, ca un `.env` local să nu le completeze: testul nu vorbește cu Telegram.
      TELEGRAM_BOT_TOKEN: "",
      TELEGRAM_GROUP_CHAT_ID: "",
    },
    stdio: "ignore",
  });
  const limita = setTimeout(() => bot.kill(), 20_000);
  try {
    const [cod] = await once(bot, "exit");
    assert.equal(cod, 1);
  } finally {
    clearTimeout(limita);
    ocupat.close();
  }
});
