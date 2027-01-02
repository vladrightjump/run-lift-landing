import { SUPABASE } from './backend';
import { memberToken } from './googleMember';
import { getTurnstileToken, isTurnstileError, type Ecran } from './turnstile';

const errors: Record<string,string> = {
  credentials:'Email sau parolă incorectă. Verifică datele sau resetează parola.',
  password:'Alege o parolă de 12 până la 128 de caractere.',
  code:'Codul nu este valid sau a expirat. Verifică ultimul email sau cere un cod nou.',
  limit:'Prea multe încercări. Așteaptă câteva minute și încearcă din nou.',
  captcha:'Verificarea de securitate a eșuat. Reîncarcă pagina și încearcă din nou.',
  invalid:'Verifică adresa de email și încearcă din nou.',
  session:'Contul nu a putut fi verificat. Reîncarcă pagina și încearcă din nou.',
  other_telegram:'Contul cu acest email e conectat la alt cont de Telegram. Scrie-i unui organizator ca să vă ajute.',
  organizer:'Unul dintre conturi are drepturi de organizator, deci nu le putem uni automat. Scrie-i unui organizator principal.',
  unavailable:'Nu am putut finaliza cererea. Încearcă din nou în câteva momente.',
};

export type MemberAction = 'login' | 'register' | 'confirm' | 'recover' | 'reset';
type Reply = {sent: true} | {token: string; user_id: string};

/** Refuzul serverului, cu mesajul gata de afișat. */
class MemberLoginError extends Error {}

/**
 * Autentificarea prin funcția Edge `member-login`, pentru `/cont` și pentru contul creat la
 * înscriere. Fiecare cerere duce un token Turnstile nou. Parola nu se păstrează nicăieri.
 */
export async function memberLogin(action: MemberAction, email: string,
  {password, otp, ecran}: {password?: unknown; otp?: unknown; ecran?: Ecran} = {}): Promise<Reply> {
  return send(action, email, {password, otp}, ecran);
}

type AttachReply = {sent: true} | {status: 'added' | 'exists'} | {status: 'combined'; token: string; user_id: string};
/** Adaugă un email contului deschis; codul e legat de sesiunea care l-a cerut. */
export async function attachEmail(id: string, action: 'attach' | 'attach_confirm' | 'attach_combine', email: string, otp: string): Promise<AttachReply> {
  return send(action, email, {otp, session: memberToken(id)});
}

async function send(action: string, email: string, extra: object, ecran?: Ecran) {
  const challenge = await getTurnstileToken(ecran);
  const response = await fetch(SUPABASE.url+'/functions/v1/member-login',{
    method:'POST',cache:'no-store',headers:{apikey:SUPABASE.publishableKey,'Content-Type':'application/json'},
    body:JSON.stringify({action,email:email.trim(),challenge,...extra}),
  });
  const data = await response.json();
  if (response.ok) return data;
  // La conectare, o parolă prea scurtă e doar o parolă greșită.
  const reason = action==='login' && data.error==='password' ? 'credentials' : data.error;
  throw new MemberLoginError(errors[reason] || errors.unavailable);
}

export const memberLoginMessage = (error: unknown) => error instanceof MemberLoginError ? error.message
  : isTurnstileError(error) ? errors.captcha : errors.unavailable;
