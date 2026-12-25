-- Accesul la Sănătate pentru cineva care nu are încă un cont. `app_config.watch_access` primește, pe lângă id-uri, și
-- adrese de email: tabul se deschide singur când omul intră cu Google cu adresa numită. Numai un cont Google
-- contează, fiindcă acolo Google a confirmat adresa. Restul rămâne: lipsă = nimeni, `all` = toți.
-- Se poate rula de mai multe ori. După ea nu se mai rulează supabase-migration-ceas.sql, care ar pune la loc funcția veche.
create or replace function runlift.watch_access(p_user uuid) returns boolean
language sql stable security definer set search_path to '' as $$
  select coalesce((select btrim(c.value)='all' or p_user::text=any(l.named) or exists(select from runlift.member_accounts m
      where m.user_id=p_user and m.google_subject is not null and lower(m.member_email)=any(l.named))
    from runlift.app_config c, lateral (select regexp_split_to_array(lower(btrim(c.value)),'\s*,\s*') as named) l
    where c.key='watch_access'),false) $$;
