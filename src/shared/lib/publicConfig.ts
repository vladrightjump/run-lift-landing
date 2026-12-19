import { parseEventConfig, type EventConfig } from '../content/eventConfig';
import { rpcStrict } from './rpc';
/**
 * Configurarea ediției publicate. Date publice, ne-personale — aceeași formă ca
 * `fetchStats`: RPC stabil peste un tabel închis de RLS, cu cheia publicabilă.
 * E o CITIRE, deci lockdown-ul pe INSERT n-o atinge.
 *
 * Întoarce `null` când documentul nu se poate randa, ca apelantul să rămână pe
 * instantaneul de build în loc să afișeze o pagină ciuntită.
 */
export const fetchPublicConfig = async (signal?: AbortSignal): Promise<EventConfig | null> => {
  return parseEventConfig(await rpcStrict<unknown>('public_config', {}, signal));
};
