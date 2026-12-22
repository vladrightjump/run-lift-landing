import { SUPABASE } from './backend';
import { getTurnstileToken, isTurnstileError } from './turnstile';

const errors: Record<string,string> = {
  credentials:'Email sau parolă incorectă. Verifică datele sau resetează parola.',
  password:'Alege o parolă de 12 până la 128 de caractere.',
  code:'Codul nu este valid sau a expirat. Verifică ultimul email sau cere un cod nou.',
  limit:'Prea multe încercări. Așteaptă câteva minute și încearcă din nou.',
  captcha:'Verificarea de securitate a eșuat. Reîncarcă pagina și încearcă din nou.',
  invalid:'Verifică adresa de email și încearcă din nou.',
  unavailable:'Nu am putut finaliza cererea. Încearcă din nou în câteva momente.',
};

export type MemberAction = 'login' | 'register' | 'confirm' | 'recover' | 'reset';
type Reply = {sent: true} | {token: string; user_id: string};

/** Refuzul serverului, cu mesajul gata de afișat. */
class MemberLoginError extends Error {}

/**
 * Singura cale spre funcția Edge `member-login`, pentru `/cont` și pentru contul creat la
 * înscriere. Fiecare cerere duce un token Turnstile nou. Parola nu se păstrează nicăieri.
 */
export async function memberLogin(action: MemberAction, email: string,
  {password, otp}: {password?: unknown; otp?: unknown} = {}): Promise<Reply> {
  const challenge = await getTurnstileToken();
  const response = await fetch(SUPABASE.url+'/functions/v1/member-login',{
    method:'POST',cache:'no-store',headers:{apikey:SUPABASE.publishableKey,'Content-Type':'application/json'},
    body:JSON.stringify({action,email:email.trim(),challenge,password,otp}),
  });
  const data = await response.json();
  if (response.ok) return data;
  // La conectare, o parolă prea scurtă e doar o parolă greșită.
  const reason = action==='login' && data.error==='password' ? 'credentials' : data.error;
  throw new MemberLoginError(errors[reason] || errors.unavailable);
}

export const memberLoginMessage = (error: unknown) => error instanceof MemberLoginError ? error.message
  : isTurnstileError(error) ? errors.captcha : errors.unavailable;
