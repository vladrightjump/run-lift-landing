import type { getMe } from './telegram.js';

export const FEEDBACK_INVITE_TEXT = {
  group: 'Salut! Vrem să aflăm cum te simți în grup și ce ți-ar plăcea să facem mai des. Răspunsurile la sondaj se salvează fără nume.',
  private: 'Salut! Ne-ar ajuta să știm cum te simți la antrenamente și ce ai vrea să facem mai des. Răspunsurile la sondaj se salvează fără nume.',
} as const;
export const FEEDBACK_INVITE_BUTTON = 'Dă feedback';

export type MemberFormLinks = { text: string; url: string }[][];

export function memberFormLinks(bot: Awaited<ReturnType<typeof getMe>>, includeProfile = false): MemberFormLinks | undefined {
  const username = bot.result?.username;
  if (!bot.ok || typeof username !== 'string' || !/^[a-z][\w]{4,31}$/i.test(username)) return undefined;
  const url = 'https://t.me/' + username + '?start=';
  const links = [[{ text: FEEDBACK_INVITE_BUTTON, url: url + 'feedback' }]];
  if (includeProfile) links.push([{ text: 'Completează profilul', url: url + 'profil' }]);
  return links;
}
