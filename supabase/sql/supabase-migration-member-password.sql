-- Shared Supabase Auth remains disabled for the public portal.
begin;
do $$ begin
  if exists (select from information_schema.columns where table_schema='runlift'
    and table_name='member_accounts' and column_name='google_email') then
    alter table runlift.member_accounts rename column google_email to member_email;
  end if;
end $$;
alter table runlift.member_accounts drop constraint if exists member_identity;
alter table runlift.member_accounts add constraint member_identity check (
  (auth_id is not null and user_id=auth_id and google_subject is null and member_email is null)
  or (auth_id is null and member_email is not null)
);
create index if not exists member_email_lookup on runlift.member_accounts(lower(member_email));

create table if not exists runlift.member_passwords (
  user_id uuid primary key references runlift.member_accounts on delete cascade,
  salt text not null, digest text not null
);
create table if not exists runlift.member_challenges (
  email text primary key, purpose text, proof text, sent_at timestamptz,
  guesses int not null default 0, sends int not null default 0, sends_since timestamptz,
  failures int not null default 0, failed_since timestamptz,
  touched_at timestamptz not null default now()
);
alter table runlift.member_passwords enable row level security;
alter table runlift.member_challenges enable row level security;
revoke all on runlift.member_passwords,runlift.member_challenges from public,anon,authenticated,service_role;

-- Only the Edge Function can call this. A code is bound to email and purpose.
-- Sign-in uses PBKDF2 outside the database. Neither password nor raw code is stored.
create or replace function runlift.password_exchange(p_action text,p_email text,p_proof text,p_salt text,p_digest text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  challenge runlift.member_challenges;
  credential runlift.member_passwords;
  uid uuid;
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
  elsif p_action in ('salt','login') then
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
  delete from runlift.google_member_sessions where expires_at<=now();
  insert into runlift.google_member_sessions(user_id) values(uid) returning token into session_id;
  return jsonb_build_object('token',session_id,'user_id',uid);
end
$$;
revoke all on function runlift.password_exchange(text,text,text,text,text) from public,anon,authenticated;
grant execute on function runlift.password_exchange(text,text,text,text,text) to service_role;
-- Both sign-in methods share the same portal and seven-day session.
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
    select user_id into organizer from runlift.google_admin_links where subject=p_subject for share;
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
create or replace function runlift.account_portal(uid uuid,mail text,p_action text,p_data jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  account runlift.member_accounts;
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

  if account.group_status='approved' then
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
  return (to_jsonb(account) - 'google_subject' - 'member_email' - 'auth_id') || jsonb_build_object('email',mail, 'events',runlift.account_events(mail),
    'schedule',coalesce(schedule,'[]'), 'history',coalesce(history,'[]'), 'program',program, 'program_key',fingerprint);
end
$$;
create or replace function runlift.google_member(p_token uuid,p_action text,p_data jsonb default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  uid uuid;
  mail text;
begin
  if p_action='logout' then
    delete from runlift.google_member_sessions where token=p_token;
    return jsonb_build_object('saved',true);
  end if;
  select s.user_id,m.member_email into uid,mail from runlift.google_member_sessions s
    join runlift.member_accounts m on m.user_id=s.user_id
    where s.token=p_token and s.expires_at>now() and m.member_email is not null for share of s;
  if uid is null then raise exception 'invalid_token'; end if;
  return runlift.account_portal(uid,mail,p_action,p_data);
end
$$;
create or replace function runlift.admin_accounts(p_token uuid, p_user uuid default null, p_action text default 'list')
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if runlift.admin_check_token(p_token) is not true then raise exception 'invalid_token'; end if;
  if p_action in ('approve','decline','revoke','enable','disable') then
    update runlift.member_accounts set
      group_status=case p_action when 'approve' then 'approved' when 'decline' then 'declined'
        when 'revoke' then 'none' else group_status end,
      online=case p_action when 'enable' then true when 'disable' then false else online end
    where user_id=p_user and case p_action
      when 'decline' then group_status='pending' when 'revoke' then group_status='approved'
      when 'approve' then group_status <> 'approved' when 'enable' then not online else online end;
    if not found then raise exception 'account_changed'; end if;
    perform runlift.sala_jurnal(p_token,'member_access',jsonb_build_object('user_id',p_user,'action',p_action));
  elsif p_action is distinct from 'list' then raise exception 'action_invalid'; end if;
  return (select coalesce(jsonb_agg(row_data order by (row_data.group_status='pending') desc, row_data.created_at desc),'[]')
    from (
      select m.user_id, m.first_name, m.last_name, m.goal, m.group_status, m.online, m.created_at, coalesce(m.member_email,u.email) as email,
        runlift.account_events(coalesce(m.member_email,u.email)) as events,
        (select count(*) from runlift.member_workouts w where w.user_id=m.user_id and done) as completed
      from runlift.member_accounts m left join auth.users u on u.id=m.auth_id
      where m.member_email is not null or (u.email_confirmed_at is not null and u.deleted_at is null)
    ) row_data);
end
$$;
commit;
