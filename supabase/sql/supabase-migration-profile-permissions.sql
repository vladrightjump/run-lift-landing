-- Individual membership grants. Only the original, independent organizer
-- accounts may delegate or revoke administration. No browser table access.
begin;
alter table runlift.admin_users add column if not exists member_id uuid unique
  references runlift.member_accounts(user_id);
-- Preserve schedule access for previously approved members only on first install.
do $$ begin
  if not exists(select 1 from information_schema.columns where table_schema='runlift'
    and table_name='member_accounts' and column_name='schedule_access') then
    alter table runlift.member_accounts add column schedule_access boolean not null default false;
    update runlift.member_accounts set schedule_access=true where group_status='approved';
  end if;
end $$;

-- Do not send a scheduled edition to the public before its release.
CREATE OR REPLACE FUNCTION runlift.public_config()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select c.config
  from runlift.event_config c
  where c.status = 'published'
    and c.published_at <= now()
    and ((c.config->>'launchAt') || (c.config->>'tz'))::timestamptz <= now()
  limit 1;
$function$;

CREATE OR REPLACE FUNCTION runlift.forteaza_editia_curenta()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'runlift'
AS $function$
begin
  -- Scriere din admin: editia e aleasa deliberat (promovare dintr-o editie
  -- arhivata), deci nu o atingem.
  if coalesce(current_setting('runlift.guard_bypass', true), '') = '1' then
    return new;
  end if;
  if runlift.public_config() is null then raise exception 'registration_closed'; end if;
  new.editie := current_event_edition();
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION runlift.public_stats()
 RETURNS json
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select json_build_object(
    'count', count(*),
    'participants', coalesce(json_agg(json_build_object('nume', r.public_name, 'echipa', r.echipa) order by r.created_at), '[]'::json),
    'waitlist', (select count(*) from runlift.event_waitlist
                  where runlift.public_config() is not null and editie = runlift.current_event_edition() and deleted_at is null)
  )
  from (
    select created_at, echipa,
      case when array_length(regexp_split_to_array(trim(nume), '\s+'), 1) > 1
        then (regexp_split_to_array(trim(nume), '\s+'))[1] || ' ' ||
             upper(left((regexp_split_to_array(trim(nume), '\s+'))[array_length(regexp_split_to_array(trim(nume), '\s+'), 1)], 1)) || '.'
        else trim(nume) end as public_name
    from runlift.registrations
    where runlift.public_config() is not null and editie = runlift.current_event_edition()
      and deleted_at is null
  ) r;
$function$;

CREATE OR REPLACE FUNCTION runlift.account_portal(uid uuid, mail text, p_action text, p_data jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  account runlift.member_accounts;
  edition jsonb := runlift.public_config();
  visible boolean;
  registrations jsonb := '[]';
  program jsonb;
  fingerprint text;
  idx integer;
  workout jsonb;
  schedule jsonb;
  history jsonb;
  today date := (now() at time zone 'Europe/Chisinau')::date;
begin
  select * into account from runlift.member_accounts where user_id=uid for update;

  if p_action in ('profile','apply') then
    if nullif(trim(p_data->>'first_name'),'') is null or nullif(trim(p_data->>'last_name'),'') is null
      then raise exception 'name_required'; end if;
    update runlift.member_accounts set first_name=trim(p_data->>'first_name'), last_name=trim(p_data->>'last_name'),
      goal=coalesce(trim(p_data->>'goal'),''),
      group_status=case when p_action='apply' and group_status in ('none','declined') then 'pending' else group_status end
      where user_id=uid returning * into account;
  elsif p_action in ('start','log') then
    if not account.online then raise exception 'online_required'; end if;
    select published into program from runlift.online_program where id=1 for share;
    fingerprint := md5(program::text);
    if program is null or fingerprint is distinct from p_data->>'program_key' then raise exception 'program_changed'; end if;
    if p_action='start' then
      if (p_data->>'date')::date not between date '0001-01-01' and date '9999-12-31' then raise exception 'date_invalid'; end if;
      update runlift.member_accounts set starts_on=(p_data->>'date')::date where user_id=uid;
    else
      idx := (p_data->>'day_index')::integer;
      workout := program->'weeks'->(idx/7)->'days'->(idx%7);
      if idx < 0 or workout->>'status' is distinct from 'training' then raise exception 'training_required'; end if;
      insert into runlift.member_workouts(user_id,program_key,day_index,title,done,note,effort)
        values(uid,fingerprint,idx,workout->>'title',(p_data->>'done')::boolean,p_data->>'note',p_data->>'effort')
      on conflict (user_id,program_key,day_index) do update set done=excluded.done, note=excluded.note,
        effort=excluded.effort, logged_at=now();
    end if;
    return jsonb_build_object('saved',true);
  elsif p_action is null or p_action not in ('read','program') then
    raise exception 'action_invalid';
  end if;

  if account.schedule_access then
    select jsonb_agg(s order by s.session_date, s.starts_at) into schedule from (
      select session_date, starts_at, location from public.training_sessions
      where session_date between today and today+13 and status='scheduled'
        and session_date+starts_at >= (now() at time zone 'Europe/Chisinau')
    ) s;
  end if;
  if account.online then
    if p_action='program' then
      select published into program from runlift.online_program where id=1;
      fingerprint := md5(program::text);
    end if;
    select jsonb_agg(w order by w.logged_at desc) into history from (
      select program_key, day_index, title, done, effort, note, logged_at
      from runlift.member_workouts where user_id=uid and (p_action <> 'program' or program_key=fingerprint)
      order by logged_at desc limit 200
    ) w;
  end if;
  visible := coalesce(((edition->>'start') || (edition->>'tz'))::timestamptz
    + (edition->>'durationHours')::numeric * interval '1 hour' > now(),false);
  if visible then
    select coalesce(jsonb_agg(e),'[]') into registrations
      from jsonb_array_elements(runlift.account_events(mail)) e where e->>'edition'=edition->>'number';
  end if;
  return (to_jsonb(account) - 'google_subject' - 'member_email' - 'auth_id') || jsonb_build_object('email',mail, 'events',registrations,
    'event_visible',visible,'registration_open',visible and
      ((edition->>'registrationDeadline') || (edition->>'tz'))::timestamptz > now(),
    'schedule',coalesce(schedule,'[]'), 'history',coalesce(history,'[]'), 'program',program, 'program_key',fingerprint);
end
$function$;

CREATE OR REPLACE FUNCTION runlift.admin_accounts(p_token uuid, p_user uuid DEFAULT NULL::uuid, p_action text DEFAULT 'list'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if runlift.admin_check_token(p_token) is not true then raise exception 'invalid_token'; end if;
  if p_action in ('approve','decline','revoke','enable','disable','show_schedule','hide_schedule') then
    update runlift.member_accounts set
      group_status=case p_action when 'approve' then 'approved' when 'decline' then 'declined'
        when 'revoke' then 'none' else group_status end,
      schedule_access=case p_action when 'show_schedule' then true when 'hide_schedule' then false else schedule_access end,
      online=case p_action when 'enable' then true when 'disable' then false else online end
    where user_id=p_user and case p_action
      when 'decline' then group_status='pending' when 'revoke' then group_status='approved'
      when 'approve' then group_status <> 'approved' when 'enable' then not online
      when 'show_schedule' then not schedule_access when 'hide_schedule' then schedule_access else online end;
    if not found then raise exception 'account_changed'; end if;
    perform runlift.sala_jurnal(p_token,'member_access',jsonb_build_object('user_id',p_user,'action',p_action));
  elsif p_action is distinct from 'list' then raise exception 'action_invalid'; end if;
  return (select coalesce(jsonb_agg(row_data order by (row_data.group_status='pending') desc, row_data.created_at desc),'[]')
    from (
      select m.user_id, m.first_name, m.last_name, m.goal, m.group_status, m.schedule_access, m.online,
        exists(select from runlift.admin_users a where a.member_id=m.user_id) as is_admin,
        exists(select from runlift.admin_sessions s join runlift.admin_users a on a.id=s.user_id
          where s.token=p_token and a.member_id is null) as can_delegate,
        exists(select from runlift.member_passwords w where w.user_id=m.user_id) as has_password,
        exists(select from runlift.organizer_google_access g where g.subject=m.google_subject) as owner_google,
        m.google_subject is not null and not exists(select from runlift.organizer_google_access g
          join runlift.admin_sessions s on s.user_id=g.user_id where s.token=p_token) as may_pair,
        m.created_at, coalesce(m.member_email,u.email) as email,
        runlift.account_events(coalesce(m.member_email,u.email)) as events,
        (select count(*) from runlift.member_workouts w where w.user_id=m.user_id and done) as completed
      from runlift.member_accounts m left join auth.users u on u.id=m.auth_id
      where m.member_email is not null or (u.email_confirmed_at is not null and u.deleted_at is null)
    ) row_data);
end
$function$;

CREATE OR REPLACE FUNCTION runlift.admin_login(p_username text, p_password text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  organizer runlift.admin_users;
  attempt runlift.admin_login_attempts;
  session_id uuid;
  failures integer;
  started timestamptz := clock_timestamp();
begin
  -- Serialize checks per organizer, including the first failed attempt.
  select * into organizer from runlift.admin_users where username=p_username and member_id is null for update;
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
$function$;

-- Fresh owner password is mandatory even when the current session came from Google.
-- A failed password returns normally so the login failure counter is committed.
create or replace function runlift.admin_organizer(p_token uuid,p_user uuid,p_action text,p_password text,p_email text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor runlift.admin_users;
  target runlift.member_accounts;
  proof uuid;
  delegated bigint;
begin
  select a.* into actor from runlift.admin_sessions s join runlift.admin_users a on a.id=s.user_id
    where s.token=p_token and s.expires_at>now() and a.member_id is null for update of a;
  if not found then raise exception 'invalid_token'; end if;
  if p_action='owners' then
    return (select jsonb_agg(jsonb_build_object('username',a.username,'self',a.id=actor.id,
      'google',exists(select from runlift.google_admin_links g join runlift.organizer_google_access w
        on w.user_id=g.user_id and w.subject=g.subject where g.user_id=a.id)) order by a.id)
      from runlift.admin_users a where a.member_id is null);
  end if;
  if p_action is null or p_action not in ('grant_admin','revoke_admin','allow_google') then raise exception 'action_invalid'; end if;
  proof := runlift.admin_login(actor.username,p_password);
  if proof is null then return jsonb_build_object('error','password'); end if;
  delete from runlift.admin_sessions where token=proof;
  select * into target from runlift.member_accounts where user_id=p_user and member_email=p_email for update;
  if not found then raise exception 'account_changed'; end if;
  select id into delegated from runlift.admin_users where member_id=p_user for update;
  if p_action='revoke_admin' then
    if delegated is null then raise exception 'account_changed'; end if;
    delete from runlift.admin_sessions where user_id=delegated;
    delete from runlift.admin_users where id=delegated;
  else
    if delegated is not null or exists(select from runlift.organizer_google_access where subject=target.google_subject)
      then raise exception 'account_changed'; end if;
    if p_action='allow_google' then
      -- An owner may preapprove only their own pairing. The Google proof and
      -- password are still required at /admin before the first Google login.
      if target.google_subject is null then raise exception 'google_required'; end if;
      insert into runlift.organizer_google_access(user_id,subject) values(actor.id,target.google_subject);
    else
      if not exists(select from runlift.member_passwords where user_id=p_user) then raise exception 'password_required'; end if;
      insert into runlift.admin_users(username,password_hash,member_id) values('member-'||p_user,'!',p_user);
    end if;
  end if;
  perform runlift.sala_jurnal(p_token,'member_access',jsonb_build_object('user_id',p_user,'action',p_action));
  return jsonb_build_object('saved',true);
end
$$;
revoke all on function runlift.admin_organizer(uuid,uuid,text,text,text) from public,anon,authenticated,service_role;
grant execute on function runlift.admin_organizer(uuid,uuid,text,text,text) to anon;

-- Password reset or a Google mailbox change must invalidate delegated sessions.
create or replace function runlift.revoke_member_admin_sessions()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  delete from runlift.admin_sessions s using runlift.admin_users a
    where a.id=s.user_id and a.member_id=old.user_id;
  -- Never transfer delegated rights to a different mailbox.
  if tg_op='DELETE' then delete from runlift.admin_users where member_id=old.user_id; end if;
  return null;
end
$$;
revoke all on function runlift.revoke_member_admin_sessions() from public,anon,authenticated,service_role;
drop trigger if exists member_admin_password on runlift.member_passwords;
create trigger member_admin_password after update or delete on runlift.member_passwords
  for each row execute function runlift.revoke_member_admin_sessions();

CREATE OR REPLACE FUNCTION runlift.password_exchange(p_action text, p_email text, p_proof text, p_salt text, p_digest text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  challenge runlift.member_challenges;
  credential runlift.member_passwords;
  uid uuid;
  delegated bigint;
  session_id uuid;
  purpose text;
begin
  if p_email is null or p_email<>lower(trim(p_email)) or length(p_email) not between 3 and 254 then return null; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_email, 107));
  delete from runlift.member_challenges where touched_at < now()-interval '1 day';
  insert into runlift.member_challenges(email) values(p_email)
    on conflict(email) do update set touched_at=now() returning * into challenge;
  -- Never combine different Google subjects, even if Google reassigns an address.
  if (select count(*) from runlift.member_accounts where lower(member_email)=p_email)>1 then return null; end if;
  select user_id into uid from runlift.member_accounts where lower(member_email)=p_email for update;
  select * into credential from runlift.member_passwords where user_id=uid;
  if p_action in ('register','recover') then
    if challenge.sent_at>now()-interval '60 seconds'
      or (challenge.sends_since>now()-interval '1 hour' and challenge.sends>=5) then
      return jsonb_build_object('error','limit');
    end if;
    if p_proof is null then return null; end if;
    update runlift.member_challenges set proof=p_proof,purpose=p_action,sent_at=now(),guesses=0,
      sends=case when sends_since>now()-interval '1 hour' then sends+1 else 1 end,
      sends_since=case when sends_since>now()-interval '1 hour' then sends_since else now() end
      where email=p_email;
    if p_action='register' and credential.user_id is not null then return jsonb_build_object('mail','existing'); end if;
    if p_action='recover' and uid is null then return jsonb_build_object('mail','none'); end if;
    return jsonb_build_object('mail',p_action);
  elsif p_action in ('salt','login','admin') then
    if challenge.failed_since>now()-interval '15 minutes' and challenge.failures>=8 then
      return jsonb_build_object('error','limit');
    end if;
    if p_action='salt' then return jsonb_build_object('salt',credential.salt); end if;
    if credential.digest is null or credential.salt is distinct from p_salt or credential.digest is distinct from p_digest then
      update runlift.member_challenges set
        failures=case when failed_since>now()-interval '15 minutes' then failures+1 else 1 end,
        failed_since=case when failed_since>now()-interval '15 minutes' then failed_since else now() end
        where email=p_email;
      return jsonb_build_object('error','credentials');
    end if;
  elsif p_action in ('confirm','reset') then
    purpose:=case when p_action='confirm' then 'register' else 'recover' end;
    if challenge.proof is null or challenge.purpose is distinct from purpose or challenge.guesses>=5
      or challenge.sent_at<=now()-interval '10 minutes' or challenge.proof is distinct from p_proof then
      update runlift.member_challenges set guesses=least(5,guesses+1) where email=p_email;
      return jsonb_build_object('error','code');
    end if;
    if (p_action='confirm' and credential.user_id is not null) or (p_action='reset' and uid is null)
      or p_digest is null or p_salt is null then return null; end if;
    if uid is null then
      insert into runlift.member_accounts(user_id,member_email) values(gen_random_uuid(),p_email) returning user_id into uid;
    end if;
    insert into runlift.member_passwords(user_id,salt,digest) values(uid,p_salt,p_digest)
      on conflict(user_id) do update set salt=excluded.salt,digest=excluded.digest;
    update runlift.member_challenges set proof=null where email=p_email;
    delete from runlift.google_member_sessions where user_id=uid;
  else return null;
  end if;
  update runlift.member_challenges set failures=0,failed_since=null where email=p_email;
  if p_action='admin' then
    select id into delegated from runlift.admin_users where member_id=uid for share;
    if not found then return jsonb_build_object('error','credentials'); end if;
    delete from runlift.admin_sessions where expires_at<=now();
    insert into runlift.admin_sessions(user_id) values(delegated) returning token into session_id;
    return jsonb_build_object('token',session_id,'user_id',uid);
  end if;
  delete from runlift.google_member_sessions where expires_at<=now();
  insert into runlift.google_member_sessions(user_id) values(uid) returning token into session_id;
  return jsonb_build_object('token',session_id,'user_id',uid);
end
$function$;

commit;
