import { handler } from './handler.ts';

const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const url = Deno.env.get('SUPABASE_URL')!;
Deno.serve(handler(Deno.env.get('GOOGLE_WEB_CLIENT_ID') ?? '', async identity => {
  const res = await fetch(url + '/rest/v1/rpc/google_exchange', {
    method: 'POST',
    headers: {
      apikey: key, Authorization: 'Bearer ' + key,
      'Content-Profile': 'runlift', 'Content-Type': 'application/json',
    },
    body: JSON.stringify(identity),
  });
  if (!res.ok) throw new Error('exchange_failed');
  return res.json();
}));
