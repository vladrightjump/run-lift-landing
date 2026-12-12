-- Apply after member-password. Only a database operator can preapprove a
-- (local organizer, stable Google subject) pair. No identities in source control.
begin;
create table if not exists runlift.organizer_google_access (
  user_id bigint primary key references runlift.admin_users(id) on delete cascade,
  subject text not null unique check (length(subject)>0)
);
alter table runlift.organizer_google_access enable row level security;
revoke all on runlift.organizer_google_access from public,anon,authenticated,service_role;
revoke all on runlift.admin_users,runlift.admin_sessions,runlift.admin_login_attempts,runlift.admin_events
  from public,anon,authenticated;
alter table runlift.admin_sessions alter column expires_at set default now()+interval '12 hours';

create or replace function runlift.admin_login(p_username text,p_password text)
returns uuid language plpgsql security definer set search_path='' as $$
declare
  organizer runlift.admin_users;
  attempt runlift.admin_login_attempts;
  session_id uuid;
  failures integer;
  started timestamptz := clock_timestamp();
begin
  -- Serialize checks per organizer, including the first failed attempt.
  select * into organizer from runlift.admin_users where username=p_username for update;
  if not found then
    perform pg_sleep(1);
    return null;
  end if;
  select * into attempt from runlift.admin_login_attempts where username=p_username;
  if attempt.locked_until > now() then
    perform pg_sleep(1);
    return null;
  end if;
  if nullif(p_password,'') is null or extensions.crypt(p_password,organizer.password_hash)
     is distinct from organizer.password_hash then
    failures := case when attempt.locked_until is null and attempt.updated_at > now()-interval '15 minutes'
      then attempt.failed_count+1 else 1 end;
    insert into runlift.admin_login_attempts(username,failed_count,locked_until,updated_at)
      values(p_username,failures,case when failures>=5 then now()+interval '15 minutes' end,now())
      on conflict(username) do update set failed_count=excluded.failed_count,
        locked_until=excluded.locked_until,updated_at=excluded.updated_at;
    perform pg_sleep(greatest(0,1-extract(epoch from clock_timestamp()-started)));
    return null;
  end if;
  -- Upgrade legacy bcrypt costs only after verifying the password.
  if split_part(organizer.password_hash,'$',3)::int < 11 then
    update runlift.admin_users set password_hash=extensions.crypt(p_password,extensions.gen_salt('bf',11))
      where id=organizer.id;
  end if;
  delete from runlift.admin_login_attempts where username=p_username;
  delete from runlift.admin_sessions where expires_at <= now();
  insert into runlift.admin_sessions(user_id) values(organizer.id) returning token into session_id;
  return session_id;
end
$$;

create or replace function runlift.google_exchange(p_kind text,p_nonce text,p_subject text,p_email text)
returns jsonb language plpgsql security definer set search_path='' as $$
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
        delete from runlift.member_passwords where user_id=member_id;
        delete from runlift.google_member_sessions where user_id=member_id;
        update runlift.member_accounts set member_email=lower(p_email) where user_id=member_id;
      end if;
    else
      update runlift.member_accounts set google_subject=p_subject
        where lower(member_email)=lower(p_email) and google_subject is null returning user_id into member_id;
      if not found then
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
$$;

create or replace function runlift.google_manage(p_username text,p_password text,p_action text,p_ticket uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  session_id uuid;
  organizer bigint;
  google_id text;
begin
  if p_action='link' then
    -- Lock in the same order as password login and unlink.
    select id into organizer from runlift.admin_users where username=p_username for update;
    select subject into google_id from runlift.google_proofs where ticket=p_ticket and expires_at>now() for update;
    if google_id is null then return jsonb_build_object('error','expired'); end if;
    perform 1 from runlift.organizer_google_access where user_id=organizer and subject=google_id for share;
    if not found then return jsonb_build_object('error','restricted'); end if;
  elsif p_action is distinct from 'unlink' then return null;
  end if;
  session_id := runlift.admin_login(p_username,p_password);
  if session_id is null then return jsonb_build_object('error','password'); end if;
  select user_id into organizer from runlift.admin_sessions where token=session_id;
  if p_action='unlink' then
    update runlift.google_proofs set ticket=null,subject=null where subject in
      (select subject from runlift.organizer_google_access where user_id=organizer);
    delete from runlift.google_admin_links where user_id=organizer;
    delete from runlift.admin_sessions where user_id=organizer and token<>session_id;
  else
    update runlift.google_proofs set ticket=null,subject=null where ticket=p_ticket;
    insert into runlift.google_admin_links(user_id,subject) values(organizer,google_id) on conflict do nothing;
    if not found then
      delete from runlift.admin_sessions where token=session_id;
      return jsonb_build_object('error','linked');
    end if;
  end if;
  return jsonb_build_object('token',session_id);
end
$$;
commit;
