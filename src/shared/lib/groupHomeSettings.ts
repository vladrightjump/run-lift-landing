import { readGroupSettings, type GroupSettings } from '../content/groupHome';
import { rpc, rpcStrict } from './rpc';

export async function loadGroupHomeSettings(signal?: AbortSignal) {
  return readGroupSettings(await rpcStrict<unknown>('public_group_home_settings', {}, signal));
}

export async function saveGroupHomeSettings(token: string, revision: number, settings: GroupSettings) {
  return readGroupSettings(await rpc<unknown>('admin_set_group_home_settings', {
    p_token: token, p_revision: revision, p_settings: settings,
  }));
}
