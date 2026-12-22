import { handler } from "./handler.ts";

const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const url = Deno.env.get("SUPABASE_URL")!;
const resend = Deno.env.get("RESEND_API_KEY")!;
const turnstile = Deno.env.get("TURNSTILE_SECRET_KEY")!;
async function rpc(name: string, args: Record<string, string | null>) {
  const response = await fetch(url + "/rest/v1/rpc/" + name, {
    method: "POST",
    headers: {
      apikey: key,
      Authorization: "Bearer " + key,
      "Content-Profile": "runlift",
      "Content-Type": "application/json",
    },
    body: JSON.stringify(args),
  });
  if (!response.ok) throw Error();
  return response.json();
}
Deno.serve(handler({
  secret: Deno.env.get("MEMBER_CODE_KEY") ?? "",
  async captcha(token) {
    const response = await fetch(
      "https://challenges.cloudflare.com/turnstile/v0/siteverify",
      {
        method: "POST",
        body: new URLSearchParams({ secret: turnstile, response: token }),
        signal: AbortSignal.timeout(10000),
      },
    );
    if (!response.ok) return false;
    const result = await response.json();
    return result.success === true && result.hostname === "parktraining.fit";
  },
  exchange: (args) => rpc("password_exchange", args),
  attach: (args) => rpc("member_email_exchange", args),
  async send(email, purpose, code) {
    const title = purpose === "existing"
      ? "Ai deja un cont Run + Lift"
      : purpose === "register" || purpose === "attach"
      ? "Confirmă adresa de email"
      : "Resetează parola";
    const message = purpose === "existing"
      ? "Intră în cont cu parola ta sau alege „Ai uitat parola?” pe https://parktraining.fit/cont."
      : "Codul tău de verificare este " + code +
        ". Expiră în 10 minute. Nu îl transmite nimănui.";
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + resend,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: Deno.env.get("MAIL_FROM") ??
          "Run + Lift <noreply@parktraining.fit>",
        to: [email],
        subject: "Run + Lift · " + title,
        text: title + "\n\n" + message +
          "\n\nDacă nu ai cerut acest mesaj, îl poți ignora.",
      }),
    });
    if (!response.ok) throw Error();
  },
}));
