// Opt in only after the account migration and email templates are ready.
// Playwright also loads the admin registry in Node, outside Vite.
export const memberAccountsEnabled = import.meta.env?.MODE === 'test'
  || (import.meta.env?.VITE_MEMBER_ACCOUNTS ?? (typeof window === 'undefined'
    ? process.env.VITE_MEMBER_ACCOUNTS : undefined)) === 'true';

export const googleClientId = import.meta.env?.VITE_GOOGLE_WEB_CLIENT_ID || '';
// Email OTP is a separate deployment. Google sessions never use shared Auth.
export const googleMembers = Boolean(googleClientId) && !memberAccountsEnabled;
export const profilesEnabled = memberAccountsEnabled || googleMembers;
