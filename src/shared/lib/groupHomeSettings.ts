import { readGroupSettings } from '../content/groupHome';
import { rpcStrict } from './rpc';

export async function loadGroupHomeSettings(signal?: AbortSignal) {
  return readGroupSettings(await rpcStrict<unknown>('public_group_home_settings', {}, signal));
}
