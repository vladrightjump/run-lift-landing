const origin = "https://parktraining.fit";
const headers = {
  "Access-Control-Allow-Origin": origin,
  "Access-Control-Allow-Headers": "content-type, apikey",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Cache-Control": "no-store",
};
const bytes = new TextEncoder();
const hex = (data: ArrayBuffer) =>
  Array.from(new Uint8Array(data), (b) => b.toString(16).padStart(2, "0")).join(
    "",
  );
function code() {
  // Discard the partial block so all six-digit codes have equal probability.
  let n;
  do {
    n = crypto.getRandomValues(new Uint32Array(1))[0];
  } while (n >= 4294000000);
  return String(n % 1000000).padStart(6, "0");
}
async function passwordHash(password: string, salt: string) {
  const key = await crypto.subtle.importKey(
    "raw",
    bytes.encode(password),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  return hex(
    await crypto.subtle.deriveBits(
      {
        name: "PBKDF2",
        hash: "SHA-256",
        salt: bytes.encode(salt),
        iterations: 600000,
      },
      key,
      256,
    ),
  );
}

type Dependencies = {
  secret: string;
  captcha: (token: string) => Promise<boolean>;
  exchange: (
    args: Record<string, string | null>,
  ) => Promise<Record<string, string> | null>;
  send: (email: string, purpose: string, code: string) => Promise<void>;
};
export function handler(deps: Dependencies) {
  const fail = (error: string, status = 400) =>
    Response.json({ error }, { status, headers });
  const ok = (body: object) => Response.json(body, { headers });
  return async (request: Request) => {
    if (request.headers.get("origin") !== origin) return fail("origin", 403);
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers });
    }
    if (
      request.method !== "POST" ||
      !request.headers.get("content-type")?.startsWith("application/json") ||
      Number(request.headers.get("content-length")) > 8192
    ) return fail("invalid");
    try {
      const { action, email: address, password, otp, challenge } = await request
        .json();
      const email = typeof address === "string"
        ? address.trim().toLowerCase()
        : "";
      if (
        email.length > 254 ||
        !/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(email) ||
        !["login", "admin", "register", "confirm", "recover", "reset"].includes(action)
      ) return fail("invalid");
      const signingIn = action === "login" || action === "admin";
      const sending = action === "register" || action === "recover";
      if (
        !sending &&
        (typeof password !== "string" || password.length < 12 ||
          password.length > 128)
      ) return fail("password");
      if (
        !sending && !signingIn &&
        (typeof otp !== "string" || !/^\d{6}$/.test(otp))
      ) return fail("code");
      if (
        !deps.secret || typeof challenge !== "string" || !challenge ||
        challenge.length > 2048 || !await deps.captcha(challenge)
      ) {
        return fail("captcha", 403);
      }
      const exchange = (
        mode: string,
        proof: string | null = null,
        salt: string | null = null,
        digest: string | null = null,
      ) =>
        deps.exchange({
          p_action: mode,
          p_email: email,
          p_proof: proof,
          p_salt: salt,
          p_digest: digest,
        });
      const purpose = action === "confirm"
        ? "register"
        : action === "reset"
        ? "recover"
        : action;
      const value = sending ? code() : otp;
      const key = await crypto.subtle.importKey(
        "raw",
        bytes.encode(deps.secret),
        { name: "HMAC", hash: "SHA-256" },
        false,
        ["sign"],
      );
      const proof = signingIn ? null : hex(
        await crypto.subtle.sign(
          "HMAC",
          key,
          bytes.encode(JSON.stringify([email, purpose, value])),
        ),
      );
      if (sending) {
        const result = await exchange(action, proof);
        if (result?.error === "limit") return fail("limit", 429);
        if (!result?.mail) return fail("unavailable", 503);
        if (result.mail !== "none") await deps.send(email, result.mail, value);
        return ok({ sent: true });
      }
      const info = signingIn ? await exchange("salt") : null;
      if (info?.error === "limit") return fail("limit", 429);
      // Do the same work for unknown users, without exposing the salt or digest.
      const salt = info?.salt || crypto.randomUUID();
      const result = await exchange(
        action,
        proof,
        salt,
        await passwordHash(password, salt),
      );
      if (result?.error === "limit") return fail("limit", 429);
      if (!result?.token || !result.user_id) {
        return fail(signingIn ? "credentials" : "code", 401);
      }
      return ok({ token: result.token, user_id: result.user_id });
    } catch {
      return fail("unavailable", 503);
    }
  };
}
