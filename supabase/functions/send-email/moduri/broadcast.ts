import { LOT_JURNAL } from "../anunt.ts";
import { json, logSends, rpc, secretValid, type LogRow, type Mod } from "../baza.ts";
import { fillVars, linkRenunt, linkuriDezabonare, loadBadge, loadTemplate } from "../mesaj.ts";
import { sendOne, urma } from "../trimitere.ts";

// Plase de siguranță GENERICE (fără dată/locație) — folosite doar dacă șablonul
// din DB lipsește sau DB-ul nu răspunde. Conținutul real, pe ediție, stă în
// `email_templates` și se editează din /admin.
const REMINDER_SUBJECT_FALLBACK = "Reminder — Run + Lift";
const REMINDER_TEXT_FALLBACK =
  `Salut, {prenume}!\n\n` +
  `Ne vedem în curând la Run + Lift. Adu echipament sport, apă și bună dispoziție!\n\n` +
  `Echipa Run + Lift`;

const ANNOUNCE_SUBJECT_FALLBACK = "S-au deschis înscrierile — Run + Lift";
const ANNOUNCE_TEXT_FALLBACK =
  `Salut, {prenume}!\n\n` +
  `S-au deschis înscrierile la Run + Lift. Înscrie-te aici:\nhttps://parktraining.fit\n\n` +
  `Echipa Run + Lift`;

// BROADCAST: către toți participanții ediției curente (reminder programat)
// Subiectul + textul implicite vin din DB (reminder → `bulk_participant_reminder`,
// anunț → `bulk_waitlist_anunt`); pot fi suprascrise prin payload.subject/text.
export const broadcast: Mod = async (payload, req) => {
  if (!(await secretValid(payload, req))) return json(401, { error: "invalid_secret" });

  const audience = payload.audience === "asteptare" ? "asteptare" : "participanti";
  const rpcName = audience === "asteptare" ? "waitlist_recipients" : "edition2_recipients";

  // Cheia șablonului poate fi impusă de apelant — asta e ce face posibil un
  // orar cu mai multe remindere: `maybe_send_reminder` trimite „cu 72h înainte"
  // pe un text și „cu 3h înainte" pe altul, prin același mod `broadcast`.
  //
  // Listă închisă, nu orice string: cheia vine dintr-un apel autentificat cu
  // secretul de broadcast, dar o cheie inexistentă ar cădea tăcut pe textul de
  // rezervă din cod — adică un email generic, plecat, deci ireparabil. Mai bine
  // pe reminderul implicit, care cel puțin e cel editat din /admin.
  //
  // Reminderele de aici trebuie să fie EXACT `REMINDER_TEMPLATE_KEYS` din
  // `src/shared/content/eventConfig.ts` (lista din care alege admin-ul). Funcția nu o
  // poate importa — alt runtime, alt bundle — deci alinierea o păzește
  // `tests/unit/edge/sendEmail.test.ts`.
  const TEMPLATES_PERMISE = [
    "bulk_participant_reminder",
    "bulk_participant_reminder_final",
    "bulk_participant_reminder_binar",
    "bulk_waitlist_anunt",
  ];
  const cerut = String(payload.template ?? "");
  const tplKey = TEMPLATES_PERMISE.includes(cerut)
    ? cerut
    : audience === "asteptare"
      ? "bulk_waitlist_anunt"
      : "bulk_participant_reminder";
  const tpl = await loadTemplate(tplKey);
  const subjFallback =
    audience === "asteptare" ? ANNOUNCE_SUBJECT_FALLBACK : REMINDER_SUBJECT_FALLBACK;
  const textFallback =
    audience === "asteptare" ? ANNOUNCE_TEXT_FALLBACK : REMINDER_TEXT_FALLBACK;

  const subject = String(payload.subject ?? tpl?.subiect ?? subjFallback);
  const text = String(payload.text ?? tpl?.text_email ?? textFallback);
  const recipients =
    (await rpc<
      { email: string; nume: string; token_unsub: string; token_renunt?: string }[]
    >(rpcName, {})) ?? [];
  if (recipients.length === 0) return json(200, { sent: 0, failed: 0, note: "no_recipients" });

  // Citit ÎNAINTEA zăvorului: o pană de rețea aici l-ar lăsa consumat fără niciun email plecat.
  const badge = await loadBadge();

  // Idempotență opțională: dacă se dă `once_key`, trimitem o SINGURĂ dată pentru acea cheie
  // (anti-dublură la reminder-ul programat / curl repetat). Broadcast-urile manuale din
  // /admin nu dau cheie, deci pot fi retrimise intenționat.
  const onceKey = typeof payload.once_key === "string" ? payload.once_key : "";
  if (onceKey) {
    const first = await rpc<boolean>("broadcast_once", { p_key: onceKey });
    if (first !== true) return json(200, { sent: 0, skipped: true, note: "already_sent" });
  }

  let sent = 0;
  const errors: { to: string; status: number }[] = [];
  const logs: LogRow[] = [];
  for (const r of recipients) {
    const dezabonare = linkuriDezabonare(r.token_unsub);
    // `waitlist_recipients` nu întoarce token de renunțare (cei de pe listă
    // n-au încă un loc de eliberat), deci acolo variabila rămâne goală și
    // rândul pe care stă cade — vezi `fillVars`.
    const body = fillVars(text, r.nume, r.email, "", linkRenunt(r.token_renunt));
    const res = await sendOne({ to: r.email, subject, text: body }, badge, dezabonare.pagina, dezabonare.api);
    if (res.ok) sent++;
    else errors.push({ to: r.email, status: res.status });
    logs.push({
      email: r.email,
      nume: r.nume,
      subiect: subject,
      text_email: body,
      mod: "broadcast",
      audienta: audience,
      sablon: tplKey,
      ...urma(res),
    });
    if (logs.length >= LOT_JURNAL) await logSends(logs.splice(0));
  }
  await logSends(logs);
  return json(200, { sent, failed: errors.length, errors });
};
