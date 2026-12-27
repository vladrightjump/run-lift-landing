import { rpcStrict } from '../../../../shared/lib/rpc';
import { useAdminResource } from '../../data/useAdminResource';
import type { OmDeAnuntat } from './BifeOameni';

export type MesajMembru = {
  id: string; text: string; created_at: string;
  /** Numele organizatorului; lipsește când a scris membrul. */
  author: string | null;
  /** De la membru: a venit prin Telegram. De la organizator: pleacă și pe Telegram. */
  telegram: boolean;
  /** Ce a spus Telegram despre mesajul organizatorului; `null` cât n-a plecat. */
  delivered: boolean | null;
  /** Botul l-a preluat de câteva minute și n-a mai spus nimic: poate a ajuns, poate nu. */
  unsure: boolean;
  /** De la membru: are răspuns sau nu cere unul. De la organizator: văzut în cont. */
  seen: boolean;
  /** Antrenamentul despre care e mesajul și cum l-a notat omul, de la 1 la 4. */
  date: string | null; effort: number | null;
};
export type OmCuMesaje = OmDeAnuntat & {
  /** Ne-a scris prin Telegram în ultima săptămână, deci îi putem răspunde acolo și cu mesajele automate oprite. */
  recent: boolean;
  messages: MesajMembru[];
};

export const asteaptaRaspuns = (om: OmCuMesaje) => om.messages.some((m) => m.author === null && !m.seen);

const incarca = (token: string, signal?: AbortSignal) => rpcStrict<OmCuMesaje[]>('admin_messages', { p_token: token }, signal);

/** `panaLa` e ultimul mesaj al membrului de pe ecran, la un răspuns; ce vine după el așteaptă mai departe. */
export const trimiteMesaj = (token: string, cerere: string, oameni: string[], text: string, panaLa: string | null) =>
  rpcStrict<OmCuMesaje[]>('admin_send_message', { p_token: token, p_members: oameni, p_text: text, p_request: cerere, p_upto: panaLa });

export const nuCereRaspuns = (token: string, panaLa: string) =>
  rpcStrict<OmCuMesaje[]>('admin_message_done', { p_token: token, p_upto: panaLa });

export function useMesaje() {
  const resursa = useAdminResource(incarca, undefined, { queryKey: ['antrenamente', 'mesaje'] });
  return { ...resursa, asteapta: resursa.date?.filter(asteaptaRaspuns).length ?? 0 };
}
