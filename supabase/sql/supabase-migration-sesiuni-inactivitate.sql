-- Sesiunile expiră după inactivitate, cu o limită absolută de la autentificare.
--   Organizatori: 2 ore fără activitate, cel mult 12 ore.
--   Sportivi (Google și parolă): 7 zile fără activitate, cel mult 30 de zile.
-- Fiecare cerere validă mută `expires_at` înainte, fără să treacă de limită. Verificările
-- existente (`expires_at > now()`) rămân corecte fără alte schimbări.
-- Se poate rula de mai multe ori. Întoarcere: la finalul fișierului.
begin;

alter table runlift.admin_sessions alter column expires_at set default now()+interval '2 hours';

-- Sesiunile deja deschise primesc ora migrării ca început: limita de 30 de zile pornește de acum.
alter table runlift.google_member_sessions
  add column if not exists created_at timestamptz not null default now();
alter table runlift.google_member_sessions alter column expires_at set default now()+interval '7 days';

-- Poarta panoului: verifică tokenul și prelungește sesiunea. Rămâne volatilă, fiindcă scrie;
-- și funcțiile care o cheamă trebuie să fie VOLATILE: PostgREST le rulează pe cele STABLE
-- read-only. Corectat în supabase-migration-admin-functii-volatile.sql.
create or replace function runlift.admin_check_token(p_token uuid)
returns boolean language plpgsql security definer set search_path to 'runlift' as $$
begin
  update runlift.admin_sessions
     set expires_at = least(now()+interval '2 hours', created_at+interval '12 hours')
   where token = p_token and expires_at > now() and created_at > now()-interval '12 hours';
  return found;
end
$$;

create or replace function runlift.google_member(p_token uuid, p_action text, p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare
  uid uuid;
  mail text;
begin
  if p_action='logout' then
    delete from runlift.google_member_sessions where token=p_token;
    return jsonb_build_object('saved',true);
  end if;
  update runlift.google_member_sessions s
     set expires_at = least(now()+interval '7 days', s.created_at+interval '30 days')
    from runlift.member_accounts m
   where s.token=p_token and s.expires_at>now() and s.created_at>now()-interval '30 days'
     and m.user_id=s.user_id and m.member_email is not null
  returning s.user_id, m.member_email into uid, mail;
  if uid is null then raise exception 'invalid_token'; end if;
  return runlift.account_portal(uid,mail,p_action,p_data);
end
$$;

commit;

-- Întoarcere (revine la expirarea fixă: 12 ore organizatori, 7 zile sportivi):
-- begin;
-- alter table runlift.admin_sessions alter column expires_at set default now()+interval '12 hours';
-- create or replace function runlift.admin_check_token(p_token uuid) returns boolean
--   language sql security definer set search_path to 'runlift' as $$
--   select exists (select 1 from admin_sessions where token = p_token and expires_at > now()); $$;
-- create or replace function runlift.google_member(...) -- corpul din supabase/schema/runlift.sql
-- commit;
