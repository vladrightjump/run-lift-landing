-- Remediere din auditul din 19 decembrie 2026 (M2).
--  • M2: un profil nu mai poate ajunge pe adresa altui profil când își schimbă
--    adresa contul Google. Două profiluri pe aceeași adresă blocau definitiv
--    autentificarea cu parolă pentru ea (`password_exchange` refuză count > 1).
--    Index unic pe lower(member_email) + `google_exchange` întoarce `email_taken`.
-- Pornește de la definiția din producție (supabase/schema/runlift.sql).
-- Independentă de migrarea access-paths. Se poate rula de mai multe ori.
begin;

-- Oprește-te înainte de orice schimbare dacă există deja dubluri.
do $$ begin
  if exists(select lower(member_email) from runlift.member_accounts where member_email is not null
    group by 1 having count(*)>1) then
    raise exception 'member_email_duplicates_exist';
  end if;
end $$;

create unique index if not exists member_accounts_member_email_lower_key
  on runlift.member_accounts (lower(member_email)) where member_email is not null;

CREATE OR REPLACE FUNCTION runlift.google_exchange(p_kind text, p_nonce text, p_subject text, p_email text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  organizer bigint;
  member_id uuid;
  session_id uuid;
begin
  if nullif(p_subject,'') is null or nullif(p_email,'') is null or nullif(p_nonce,'') is null
    then return null; end if;
  delete from runlift.google_proofs where expires_at <= now();
  insert into runlift.google_proofs(nonce) values(p_nonce) on conflict do nothing;
  if not found then return null; end if;
  if p_kind='admin' then
    select user_id into organizer from runlift.organizer_google_access where subject=p_subject for share;
    if not found then return jsonb_build_object('error','restricted'); end if;
    perform 1 from runlift.google_admin_links where user_id=organizer and subject=p_subject for share;
    if not found then
      update runlift.google_proofs set ticket=gen_random_uuid(),subject=p_subject
        where nonce=p_nonce returning ticket into session_id;
      return jsonb_build_object('ticket',session_id,'email',p_email);
    end if;
    delete from runlift.admin_sessions where expires_at <= now();
    insert into runlift.admin_sessions(user_id) values(organizer) returning token into session_id;
    return jsonb_build_object('token',session_id);
  elsif p_kind='member' then
    -- The verified Google address can open an email-only account. Once bound,
    -- only that subject can use Google. A changed address retires the old password.
    perform pg_advisory_xact_lock(hashtextextended(lower(p_email),107));
    select user_id into member_id from runlift.member_accounts where google_subject=p_subject for update;
    if found then
      if exists(select from runlift.member_accounts where user_id=member_id and lower(member_email)<>lower(p_email)) then
        -- Noua adresă e deja a altui profil: nu le unim și nu lăsăm două profiluri pe aceeași adresă.
        if exists(select from runlift.member_accounts where lower(member_email)=lower(p_email) and user_id<>member_id) then
          return jsonb_build_object('error','email_taken');
        end if;
        delete from runlift.member_passwords where user_id=member_id;
        delete from runlift.google_member_sessions where user_id=member_id;
        update runlift.member_accounts set member_email=lower(p_email) where user_id=member_id;
      end if;
    else
      update runlift.member_accounts set google_subject=p_subject
        where lower(member_email)=lower(p_email) and google_subject is null returning user_id into member_id;
      if not found then
        -- Adresa e a unui profil legat de alt cont Google: nu combinăm subiecte diferite.
        if exists(select from runlift.member_accounts where lower(member_email)=lower(p_email)) then
          return jsonb_build_object('error','email_taken');
        end if;
        insert into runlift.member_accounts(user_id,google_subject,member_email)
          values(gen_random_uuid(),p_subject,lower(p_email)) returning user_id into member_id;
      end if;
    end if;
    delete from runlift.google_member_sessions where expires_at <= now();
    insert into runlift.google_member_sessions(user_id) values(member_id) returning token into session_id;
    return jsonb_build_object('token',session_id,'user_id',member_id);
  end if;
  return null;
end
$function$
;

revoke all on function runlift.google_exchange(text,text,text,text) from public,anon,authenticated;
grant execute on function runlift.google_exchange(text,text,text,text) to service_role;
commit;
