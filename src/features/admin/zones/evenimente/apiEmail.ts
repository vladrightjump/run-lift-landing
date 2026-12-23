/** Emailurile din backoffice: șabloane, jurnalul de livrare și funcția `send-email`. Se cer din `./api`. */
import { SUPABASE } from '../../../../shared/lib/config';
import { SubmitHttpError } from '../../../../shared/lib/errors';
import { InvalidTokenError, rpc } from '../../../../shared/lib/rpc';

export type AdminEmailTemplate = {
  cheie: string;
  subiect: string;
  text_email: string;
  actualizat_la: string;
};

/** Șabloanele de email editabile din backoffice. */
export const listEmailTemplates = (
  token: string,
  signal?: AbortSignal
): Promise<AdminEmailTemplate[]> =>
  rpc<AdminEmailTemplate[]>('admin_list_email_templates', { p_token: token }, signal);

export const saveEmailTemplate = (
  token: string,
  cheie: string,
  subiect: string,
  text: string
): Promise<void> =>
  rpc<void>('admin_save_email_template', {
    p_token: token,
    p_cheie: cheie,
    p_subiect: subiect,
    p_text: text,
  });

/* ---- Jurnal de livrare a emailurilor (email_log) ---- */

export type AdminEmailLogEntry = {
  id: string;
  created_at: string;
  email: string;
  nume: string;
  subiect: string;
  text_email: string;
  /** Cine a declanșat trimiterea. */
  mod: 'admin' | 'confirm' | 'promoted' | 'info' | 'broadcast' | 'alert' | 'anunt' | 'anunt_test';
  /** `istoric` = anunțul către toți participanții de până acum. */
  audienta: 'participanti' | 'asteptare' | 'istoric' | '';
  /**
   * Cheia șablonului cu care s-a randat mesajul; `null` pe rândurile de dinainte
   * ca jurnalul s-o rețină. Fără ea, o difuzare nu se poate rejuca: orarul are
   * două șabloane pentru aceeași audiență, iar ghicitul ar retrimite alt text.
   */
  sablon: string | null;
  status: 'trimis' | 'esuat';
  /** Codul HTTP de la Resend (200 la succes, 4xx/5xx la eșec). */
  provider_status: number | null;
  /** Corpul răspunsului de la provider — motivul concret al eșecului. */
  eroare: string | null;
  editie: number;
};

/**
 * `editie` lipsă = ediția curentă. Cele mai noi primele.
 *
 * `cuText`: corpul emailului e câmpul greu și e nevoie de el doar în tab-ul
 * „Livrare". Poll-ul de fundal îl cere `false` ca să nu care sute de KB la
 * fiecare refresh — rândurile vin atunci cu `text_email: ''`.
 */
export const listEmailLog = (
  token: string,
  editie?: number,
  cuText = true,
  signal?: AbortSignal
): Promise<AdminEmailLogEntry[]> =>
  rpc<AdminEmailLogEntry[]>(
    'admin_list_email_log',
    { p_token: token, p_editie: editie ?? null, p_cu_text: cuText },
    signal
  );

/* ---- Email (funcția Edge `send-email` → Resend) ---- */

export type EmailMessage = { to: string; subject: string; text: string };
export type SendEmailResult = {
  sent: number;
  failed: number;
  errors?: { to: string; status: number }[];
  /** `true` când zăvorul a oprit o difuzare deja trimisă pe aceeași cheie. */
  skipped?: boolean;
  note?: string;
};

const FUNCTIONS_URL = `${SUPABASE.url}/functions/v1`;

/**
 * Cererea către `send-email`, aceeași pentru toate modurile din backoffice.
 *
 * Un 401 înseamnă mereu sesiune expirată. Restul refuzurilor le traduce
 * `refuz`, pentru că ecranul anunțului are codurile lui.
 */
const cheamaSendEmail = async <T>(
  corp: Record<string, unknown>,
  signal?: AbortSignal,
  refuz: (status: number, body: { error?: string }) => Error = (status, body) =>
    new SubmitHttpError(status, JSON.stringify(body))
): Promise<T> => {
  const res = await fetch(`${FUNCTIONS_URL}/send-email`, {
    method: 'POST',
    headers: { apikey: SUPABASE.publishableKey, 'Content-Type': 'application/json' },
    body: JSON.stringify(corp),
    signal,
  });
  const body = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) {
    if (res.status === 401) throw new InvalidTokenError();
    throw refuz(res.status, body);
  }
  return body as T;
};

/**
 * Trimitere în masă din backoffice — protejată de token pe server.
 * `audience`/`editie` nu schimbă ce se trimite; ajung doar în `email_log`, ca
 * tab-ul „Livrare" să știe pe ce listă și pe ce ediție a fost trimis emailul.
 */
export const sendBulkEmail = (
  token: string,
  messages: EmailMessage[],
  meta?: {
    audience?: 'participanti' | 'asteptare';
    editie?: number;
    /**
     * Cheie de idempotență (`src/features/admin/zones/evenimente/sendLock.ts`). Serverul trimite o singură
     * dată per cheie; a doua oară întoarce `skipped: true`. Lipsa ei păstrează
     * comportamentul de dinainte de zăvor.
     */
    onceKey?: string;
  },
  signal?: AbortSignal
): Promise<SendEmailResult> =>
  cheamaSendEmail(
    {
      mode: 'admin',
      token,
      messages,
      audience: meta?.audience,
      editie: meta?.editie,
      once_key: meta?.onceKey,
    },
    signal
  );

export type EmailPreview = {
  /** HTML-ul exact cum pleacă — randat de aceeași funcție ca trimiterile. */
  html: string;
  subiect: string;
  /** Destinatarul real pentru care s-au completat variabilele. */
  pentru: { email: string; nume: string };
  /** `true` când s-a randat ciorna trimisă, nu șablonul din bază. */
  ciorna?: boolean;
};

/**
 * HTML-ul randat al unui șablon, pentru un destinatar real al ediției.
 *
 * Nu trimite nimic și nu scrie în `email_log`. Fără `email`, serverul alege
 * primul destinatar al ediției — previzualizarea are nevoie de o persoană
 * concretă, altfel variabilele rămân acolade și exact ce trebuie verificat
 * (linkurile) nu se poate verifica.
 */
export const previewEmailHtml = async (
  token: string,
  template: string,
  optiuni: {
    /** Destinatarul ale cărui date completează variabilele. Lipsă: primul înscris. */
    email?: string;
    /** Textul din editor, încă nepublicat. Lipsă: se randează șablonul din bază. */
    ciorna?: { subiect: string; text: string };
  } = {},
  signal?: AbortSignal
): Promise<EmailPreview> => {
  const { email, ciorna } = optiuni;
  const body = await cheamaSendEmail<EmailPreview>(
    { mode: 'preview', token, template, email, ...ciorna },
    signal
  );
  // O funcție `send-email` mai veche decât site-ul ignoră ciorna și randează
  // șablonul din bază. Fără confirmare, ecranul l-ar prezenta drept ciornă.
  if (ciorna && body.ciorna !== true) {
    throw new Error('draft_not_rendered');
  }
  return body;
};

/* ---- Anunțul către toți participanții de până acum (`send-email` → `anunt`) ---- */

/**
 * Un om care primește anunțul. FĂRĂ tokenul de dezabonare: lista o rezolvă
 * serverul (`anunt_recipients`), iar clientul are nevoie doar să vadă cine e.
 */
export type DestinatarAnunt = {
  email: string;
  nume: string;
  /** Ultima ediție la care a fost înscris. */
  ultima_editie: number;
};

/** Refuzul funcției, cu codul ei — `motivEroareAnunt` îl traduce. */
export class AnuntError extends Error {
  constructor(
    readonly status: number,
    readonly cod: string
  ) {
    super(cod);
  }
}

const postAnunt = <T>(token: string, corp: Record<string, unknown>, signal?: AbortSignal): Promise<T> =>
  cheamaSendEmail<T>(
    { mode: 'anunt', token, ...corp },
    signal,
    (status, body) => new AnuntError(status, body.error ?? `http_${status}`)
  );

/** Cine ar primi anunțul acum. Nu trimite și nu scrie nimic. */
export const previewAnunt = (
  token: string,
  signal?: AbortSignal
): Promise<{ total: number; destinatari: DestinatarAnunt[] }> =>
  postAnunt(token, { dry_run: true }, signal);

/** Un singur email, la operator, randat ca pentru primul om din listă. */
export const trimiteTestAnunt = (
  token: string,
  date: { catre: string; subiect: string; text: string; sablon?: string }
): Promise<SendEmailResult> =>
  postAnunt(token, {
    test_to: date.catre,
    subject: date.subiect,
    text: date.text,
    sablon: date.sablon,
  });

/**
 * Anunțul propriu-zis. `exclude` doar SCOATE oameni — serverul recalculează
 * lista la trimitere, deci un tab vechi nu poate trimite cuiva din afara ei.
 */
export const trimiteAnunt = (
  token: string,
  date: { subiect: string; text: string; exclude: string[]; onceKey: string; sablon?: string }
): Promise<SendEmailResult> =>
  postAnunt(token, {
    subject: date.subiect,
    text: date.text,
    exclude: date.exclude,
    once_key: date.onceKey,
    sablon: date.sablon,
  });

/** Refuzul serverului la o rejucare, cu motivul din `admin_replay_lookup`. */
export type ReplayRefuz =
  | 'mod_exclus'
  | 'sablon_necunoscut'
  | 'destinatar_lipsa'
  | 'dezabonat'
  | 'jurnal_lipsa'
  /** Anunț: între timp s-a înscris la ediția curentă, deci nu mai e în audiență. */
  | 'nu_mai_e_in_audienta';

/**
 * Rejoacă o trimitere eșuată prin fluxul MODULUI ei.
 *
 * Nu reia textul din jurnal: serverul reconstruiește mesajul din șablon și din
 * starea de acum a destinatarului. De aceea poate refuza — cine s-a dezabonat
 * între timp nu mai e destinatar, iar o înscriere ștearsă n-are cui primi.
 */
export const replayEmail = (
  token: string,
  logId: string
): Promise<{ sent: number; failed: number; mod: string }> =>
  cheamaSendEmail({ mode: 'replay', token, log_id: logId });
