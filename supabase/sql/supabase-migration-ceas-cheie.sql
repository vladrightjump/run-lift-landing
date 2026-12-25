-- Cheia care criptează accesul la conturile de ceas. Baza o creează singură, o singură dată, și o ține în Supabase Vault.
--  • Nimeni nu o generează, nu o copiază și nu o vede: valoarea nu apare în cerere, în jurnal sau în cod.
--  • Pe disc și în copiile de siguranță stă criptată, cu o cheie pe care Supabase o ține în afara bazei.
--  • O citește numai funcția Edge `watch-coros`, prin `watch_key`.
-- Se poate rula de mai multe ori: o cheie existentă nu se înlocuiește, altfel toți ar trebui să-și conecteze ceasul din nou.
begin;

do $$ begin
  if not exists(select from vault.secrets where name='runlift_watch_token_key') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32),'base64'), 'runlift_watch_token_key',
      'Run + Lift: criptează accesul la conturile de ceas. Nu se schimbă și nu se șterge.');
  end if;
end $$;

create or replace function runlift.watch_key() returns text
language sql stable security definer set search_path to '' as $$
  select s.decrypted_secret from vault.decrypted_secrets s where s.name='runlift_watch_token_key' $$;
revoke all on function runlift.watch_key() from public, anon, authenticated, service_role;
grant execute on function runlift.watch_key() to service_role;

commit;
