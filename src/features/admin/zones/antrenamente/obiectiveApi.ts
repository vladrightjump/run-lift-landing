import type { Goal } from '../../../../shared/lib/member';
import { asteaptaRaspuns } from '../../../../shared/lib/obiective';
import { rpcStrict } from '../../../../shared/lib/rpc';
import { useAdminResource } from '../../data/useAdminResource';

export type OmCuObiective = {
  person: string; name: string; username: string | null; member_id: string | null;
  /** Antrenamentele din ultimele 30 de zile la care a răspuns „Vin”; lipsește fără fișă de membru. */
  came: number | null;
  goals: (Goal & { created_at: string })[];
};

const incarcaObiective = (token: string, signal?: AbortSignal) =>
  rpcStrict<OmCuObiective[]>('admin_goals', { p_token: token }, signal);

/** `obiectiv` e textul văzut de organizator: serverul refuză dacă membrul l-a schimbat între timp. */
export const raspundeLaObiectiv = (token: string, id: string, obiectiv: string, raspuns: string) =>
  rpcStrict<OmCuObiective[]>('admin_goal_reply', { p_token: token, p_id: id, p_goal: obiectiv, p_text: raspuns });

export function useObiective() {
  const resursa = useAdminResource(incarcaObiective, undefined, { queryKey: ['antrenamente', 'obiective'] });
  return { ...resursa, faraRaspuns: resursa.date?.flatMap((om) => om.goals).filter(asteaptaRaspuns).length ?? 0 };
}
