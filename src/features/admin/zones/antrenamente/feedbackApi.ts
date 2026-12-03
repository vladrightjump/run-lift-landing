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

type ProfilFeedback = { display_name: string; training_goal: string | null };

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

const cereriNerezolvate = new Map<string, string>();

export async function cereFeedback(token: string, memberId: string | null): Promise<void> {
  const cheie = 'runlift_feedback_pending:' + (memberId ?? 'grup');
  let id = cereriNerezolvate.get(cheie);
  if (!id) {
    // Refolosește cererea după o confirmare pierdută, inclusiv după reîncărcarea tabului.
    try {
      id = sessionStorage.getItem(cheie) ?? crypto.randomUUID();
      sessionStorage.setItem(cheie, id);
    } catch {
      id ??= crypto.randomUUID();
    }
    cereriNerezolvate.set(cheie, id);
  }

  const trimis = await rpc<string>('admin_sala_feedback_invite', {
    p_token: token, p_request: id, p_member_id: memberId,
  });
  if (trimis !== id) throw new Error('Invitație neconfirmată');

  if (cereriNerezolvate.get(cheie) === id) {
    cereriNerezolvate.delete(cheie);
    try {
      sessionStorage.removeItem(cheie);
    } catch {
      // Fără stocare în browser, păstrăm cererile nerezolvate în memorie.
    }
  }
}

export function mesajRefuzInvitatie(err: unknown): string | null {
  if (migrareLipsa(err)) return 'Trimiterea va fi disponibilă după aplicarea migrării de feedback.';
  if (err instanceof SubmitHttpError && err.message.includes('invite_recipient_ineligible')) {
    return 'Membrul selectat nu mai poate primi invitația în privat.';
  }
  return null;
}
