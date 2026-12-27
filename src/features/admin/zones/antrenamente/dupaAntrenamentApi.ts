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

export type Intrebari = {
  /** Botul întreabă singur după fiecare antrenament: pe toți cei care au venit sau doar pe cei din `picked`. */
  auto: boolean; everyone: boolean; picked: string[];
  bot_on: boolean;
  /** Pe unde îi ajunge întrebarea fiecăruia. */
  people: { id: string; name: string; telegram: boolean; account: boolean }[];
  /** Antrenamentele la care se mai poate răspunde. */
  trainings: { id: string; date: string; starts_at: string; came: string[]; asked: string[] }[];
};

export const incarcaIntrebari = (token: string, signal?: AbortSignal) =>
  rpcStrict<Intrebari>('admin_training_asks', { p_token: token }, signal);

/** `oameni` lipsește când întrebarea merge la toți cei care au venit. */
export const salveazaAutomat = (token: string, pornit: boolean, oameni: string[] | null) =>
  rpcStrict<Intrebari>('admin_training_auto', { p_token: token, p_on: pornit, p_members: oameni });

export const intreabaAcum = (token: string, antrenament: string, oameni: string[]) =>
  rpcStrict<Intrebari>('admin_ask_training', { p_token: token, p_session: antrenament, p_members: oameni });

const incarca = (token: string, signal?: AbortSignal) =>
  rpcStrict<AntrenamentNotat[]>('admin_training_feedback', { p_token: token }, signal);

/** `vazut` e răspunsul de pe ecran: serverul refuză dacă alt organizator l-a schimbat între timp. */
export const raspundeLaNota = (token: string, id: string, vazut: string | null, raspuns: string) =>
  rpcStrict<AntrenamentNotat[]>('admin_note_reply', { p_token: token, p_id: id, p_seen: vazut, p_text: raspuns });

export function useDupaAntrenament() {
  const resursa = useAdminResource(incarca, undefined, { queryKey: ['antrenamente', 'dupa-antrenament'] });
  return { ...resursa, noteFaraRaspuns: resursa.date?.flatMap((a) => a.notes).filter((n) => !n.reply).length ?? 0 };
}
