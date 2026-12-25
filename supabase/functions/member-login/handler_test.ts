import { handler } from "./handler.ts";
Deno.test("member credentials stay server-side and a code is specific to the mailbox and action", async () => {
  let sent = "", proof = "", digest = "", salt = "", calls = 0;
  const run = handler({
    secret: "fixture",
    captcha: async (t) => t === "ok",
    send: async (mail, _purpose, code) => {
      if (mail !== "user@example.com") throw Error();
      sent = code;
    },
    attach: () => Promise.reject(Error("wrong route")),
    exchange: async (a): Promise<Record<string, string> | null> => {
      calls++;
      if (a.p_action === "register") {
        proof = a.p_proof!;
        return { mail: "register" };
      }
      if (a.p_action === "salt") return { salt };
      if (a.p_action === "confirm" && a.p_proof === proof) {
        digest = a.p_digest!;
        salt = a.p_salt!;
      } else if (!(a.p_action === "login" || a.p_action === "admin") || digest !== a.p_digest) return null;
      return { token: "session", user_id: "fixture" };
    },
  });
  const submit = (action: string, params = {}) =>
    run(
      new Request("https://example.test", {
        method: "POST",
        headers: {
          origin: "https://runlift.md",
          "content-type": "application/json",
        },
        body: JSON.stringify({
          action,
          email: "User@example.com",
          otp: sent,
          password: "password-test",
          challenge: "ok",
          ...params,
        }),
      }),
    );
  if ((await submit("register", { challenge: "bad" })).ok || calls) {
    throw Error("captcha");
  }
  const result = await submit("register");
  if (
    !/^\d{6}$/.test(sent) || proof.length !== 64 ||
    (await result.text()).includes(sent)
  ) throw Error("mail");
  if (
    (await submit("reset")).ok ||
    (await submit("confirm", { email: "another@example.com" })).ok
  ) throw Error("misbound code");
  if (
    !(await submit("confirm")).ok || digest.length !== 64 ||
    !(await submit("login")).ok || !(await submit("admin", { otp: undefined })).ok
  ) throw Error("login");
  if ((await submit("login", { password: "wrong-password" })).ok) {
    throw Error("bad password");
  }
});

Deno.test("an email added from an open account needs a code bound to that session", async () => {
  const session = "11111111-1111-4111-8111-111111111111";
  const calls: Record<string, string>[] = [];
  let sent = "", purpose = "", reply: Record<string, string> = { mail: "attach" };
  const run = handler({
    secret: "fixture",
    captcha: (t) => Promise.resolve(t === "ok"),
    send: (_mail, kind, code) => {
      sent = code;
      purpose = kind;
      return Promise.resolve();
    },
    exchange: () => Promise.reject(Error("wrong route")),
    attach: (args) => {
      calls.push(args);
      return Promise.resolve(reply);
    },
  });
  const submit = (action: string, params = {}, origin = "https://runlift.md") =>
    run(
      new Request("https://example.test", {
        method: "POST",
        headers: { origin, "content-type": "application/json" },
        body: JSON.stringify({
          action,
          email: "User@example.com",
          session,
          otp: sent,
          challenge: "ok",
          ...params,
        }),
      }),
    );
  const refused = [
    await submit("attach", {}, "https://example.com"),
    await submit("attach", { challenge: "bad" }),
    await submit("attach", { email: "nope" }),
    await submit("attach", { session: undefined }),
    await submit("attach", { session: "nope" }),
    await submit("attach_confirm", { otp: "12" }),
  ];
  if (refused.some((r) => r.ok) || calls.length || sent) throw Error("refusal");

  const old = await submit("nope", {}, "https://parktraining.fit");
  if (
    old.status !== 400 ||
    old.headers.get("access-control-allow-origin") !== "https://parktraining.fit"
  ) throw Error("old address refused");

  const first = await submit("attach");
  if (
    !first.ok || !/^\d{6}$/.test(sent) || purpose !== "attach" ||
    (await first.text()).includes(sent)
  ) throw Error("mail");
  reply = { status: "exists" };
  if ((await (await submit("attach_confirm")).json()).status !== "exists") {
    throw Error("status");
  }
  await submit("attach_combine");
  await submit("attach_confirm", {
    session: "22222222-2222-4222-8222-222222222222",
  });
  const [asked, confirmed, combined, elsewhere] = calls;
  if (
    asked.p_proof.length !== 64 || asked.p_email !== "user@example.com" ||
    asked.p_token !== session || confirmed.p_proof !== asked.p_proof ||
    combined.p_proof !== asked.p_proof || elsewhere.p_proof === asked.p_proof
  ) throw Error("proof");

  for (
    const [error, status] of [["limit", 429], ["code", 401], ["session", 401], [
      "other_telegram",
      409,
    ], ["organizer", 409]] as const
  ) {
    reply = { error };
    const response = await submit("attach_confirm");
    if (response.status !== status || (await response.json()).error !== error) {
      throw Error(error);
    }
  }
});
