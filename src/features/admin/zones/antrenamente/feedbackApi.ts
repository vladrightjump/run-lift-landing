import { SubmitHttpError } from '../../../../shared/lib/errors';
import { rpc } from '../../../../shared/lib/rpc';

export type PerioadaFeedback = 30 | 90;

export type InvitatieFeedback = {
  id: string;
  member_id: string | null;
  recipient: string;
  status: 'pending' | 'sending' | 'sent' | 'failed' | 'unconfirmed';
  result: string | null;
  created_at: string;
};

export type FeedbackAdmin = {
  from_date: string;
  through_date: string;
  total: number;
  feelings: number[];
  topics: number[];
  comment_count: number;
  comments: { comment: string; submitted_on: string }[];
  invites: InvitatieFeedback[];
};

type ProfilFeedback = { display_name: string; full_name?: string | null; training_goal: string | null; birth_date?: string | null };
type ProfilTelegram = Omit<ProfilFeedback, 'display_name'>;

const migrareLipsa = (err: unknown) =>
  err instanceof SubmitHttpError && /"code"\s*:\s*"(?:PGRST202|42883|42P01)"/.test(err.message);

export async function incarcaFeedback(token: string, zile: PerioadaFeedback, signal?: AbortSignal) {
  try {
    const data = await rpc<FeedbackAdmin>('admin_sala_feedback_dashboard', { p_token: token, p_days: zile }, signal);
    if (!data || !Array.isArray(data.invites)) throw new Error('Răspuns feedback nevalid');
    return data;
  } catch (err) {
    if (migrareLipsa(err)) return 'migrare_lipsa' as const;
    throw err;
  }
}

export async function incarcaProfilFeedback(
  token: string, memberId: string, signal?: AbortSignal
): Promise<ProfilFeedback | null | 'migrare_lipsa'> {
  try {
    return (await rpc<ProfilFeedback | null>('admin_sala_feedback_profile', {
      p_token: token, p_member_id: memberId,
    }, signal)) ?? null;
  } catch (err) {
    if (migrareLipsa(err)) return 'migrare_lipsa';
    throw err;
  }
}

export async function incarcaProfilTelegram(token: string, telegramId: number, signal?: AbortSignal) {
  try {
    return (await rpc<ProfilTelegram | null>('admin_sala_onboarding_profile', {
      p_token: token, p_telegram_id: telegramId,
    }, signal)) ?? null;
  } catch (err) {
    if (migrareLipsa(err)) return 'migrare_lipsa' as const;
    throw err;
  }
}

const cereriNerezolvate = new Map<string, string>();

export const LIMITA_MESAJ_INVITATIE = 600;

async function cheieCerere(memberId: string | null, mesaj: string | null, telegramId: number | null) {
  const destinatar = 'runlift_feedback_pending:' + (memberId ?? 'grup');
  if (!mesaj) return { cheie: destinatar, persista: true };
  const cont = `${destinatar}:${telegramId}`;
  if (!crypto.subtle) return { cheie: cont + ':memorie:' + mesaj, persista: false };
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(mesaj));
  const amprenta = Array.from(new Uint8Array(digest), octet => octet.toString(16).padStart(2, '0')).join('');
  return { cheie: cont + ':sha256:' + amprenta, persista: true };
}

export async function cereFeedback(
  token: string, memberId: string | null, mesajPersonalizat: string | null, telegramId: number | null,
): Promise<void> {
  const mesaj = mesajPersonalizat?.trim() || null;
  const { cheie, persista } = await cheieCerere(memberId, mesaj, telegramId);
  let id = cereriNerezolvate.get(cheie);
  if (!id) {
    id = crypto.randomUUID();
    // Refolosește cererea după o confirmare pierdută, inclusiv după reîncărcarea tabului.
    if (persista) {
      try {
        id = sessionStorage.getItem(cheie) ?? id;
        sessionStorage.setItem(cheie, id);
      } catch {
        // Furnizorul de stocare poate fi dezactivat în browser.
      }
    }
    cereriNerezolvate.set(cheie, id);
  }

  const trimis = await rpc<string>('admin_sala_feedback_invite', {
    p_token: token, p_request: id, p_member_id: memberId,
    ...(mesaj ? { p_message: mesaj, p_expected_telegram_user_id: telegramId } : {}),
  });
  if (trimis !== id) throw new Error('Invitație neconfirmată');

  if (cereriNerezolvate.get(cheie) === id) {
    cereriNerezolvate.delete(cheie);
    if (persista) {
      try {
        sessionStorage.removeItem(cheie);
      } catch {
        // Confirmarea serverului încheie cererea chiar și fără stocare locală.
      }
    }
  }
}

export const destinatarFeedbackSchimbat = (err: unknown) =>
  err instanceof SubmitHttpError && err.message.includes('invite_recipient_changed');

export function mesajRefuzInvitatie(err: unknown): string | null {
  if (migrareLipsa(err)) return 'Trimiterea va fi disponibilă după aplicarea migrării de feedback.';
  if (!(err instanceof SubmitHttpError)) return null;
  if (destinatarFeedbackSchimbat(err)) return 'Contul Telegram al membrului s-a schimbat. Întoarce-te și alege din nou destinatarul.';
  if (err.message.includes('invite_recipient_ineligible')) return 'Membrul selectat nu mai poate primi invitația în privat.';
  if (err.message.includes('invite_message_too_long')) return `Mesajul poate avea cel mult ${LIMITA_MESAJ_INVITATIE} de caractere.`;
  if (err.message.includes('invite_message_requires_member')) return 'Mesajul personalizat poate fi trimis doar unui membru.';
  return null;
}
