import type { TrainingNote } from '../../../../shared/lib/member';
import { rpcStrict } from '../../../../shared/lib/rpc';
import { useAdminResource } from '../../data/useAdminResource';

export type AntrenamentNotat = {
  id: string; date: string; starts_at: string;
  /** Câți au răspuns „Vin” la sondaj. */
  came: number;
  /** `effort` de la 1 la 4, în ordinea din `EFORTURI`. */
  ratings: { member_id: string; name: string; effort: number }[];
  notes: (Omit<TrainingNote, 'date'> & { member_id: string; name: string })[];
};

const incarca = (token: string, signal?: AbortSignal) =>
  rpcStrict<AntrenamentNotat[]>('admin_training_feedback', { p_token: token }, signal);

/** `vazut` e răspunsul de pe ecran: serverul refuză dacă alt organizator l-a schimbat între timp. */
export const raspundeLaNota = (token: string, id: string, vazut: string | null, raspuns: string) =>
  rpcStrict<AntrenamentNotat[]>('admin_note_reply', { p_token: token, p_id: id, p_seen: vazut, p_text: raspuns });

export function useDupaAntrenament() {
  const resursa = useAdminResource(incarca, undefined, { queryKey: ['antrenamente', 'dupa-antrenament'] });
  return { ...resursa, noteFaraRaspuns: resursa.date?.flatMap((a) => a.notes).filter((n) => !n.reply).length ?? 0 };
}
