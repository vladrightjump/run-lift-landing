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
          origin: "https://parktraining.fit",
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
