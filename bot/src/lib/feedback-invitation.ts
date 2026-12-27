export const FEEDBACK_INVITE_TEXT = {
  group: 'Salut! Vrem să aflăm cum te simți în grup și ce ți-ar plăcea să facem mai des. Răspunsurile la sondaj se salvează fără nume.',
  private: 'Salut! Ne-ar ajuta să știm cum te simți la antrenamente și ce ai vrea să facem mai des. Răspunsurile la sondaj se salvează fără nume.',
} as const;
export const FEEDBACK_INVITE_BUTTON = 'Dă feedback';

export type MemberFormLinks = { text: string; url: string }[][];
type BotIdentity = { ok: boolean; result?: { username?: string } };

export function memberFormDeepLink(bot: BotIdentity, form: 'feedback' | 'profil' | 'training' | 'cont' | 'eveniment' | `nota_${string}`): string | undefined {
  const username = bot.result?.username;
  if (bot.ok && typeof username === 'string' && /^[a-z][\w]{4,31}$/i.test(username)) {
    return `https://t.me/${username}?start=${form}`;
  }
}

export function memberFormLinks(bot: BotIdentity, includeProfile = false): MemberFormLinks | undefined {
  const feedback = memberFormDeepLink(bot, 'feedback');
  if (!feedback) return undefined;
  const links = [[{ text: FEEDBACK_INVITE_BUTTON, url: feedback }]];
  const profile = includeProfile && memberFormDeepLink(bot, 'profil');
  if (profile) links.push([{ text: 'Completează profilul', url: profile }]);
  return links;
}
