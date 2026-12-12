-- Keep Google identities local to Run + Lift. Never mint a shared Auth JWT.
begin;
alter table runlift.member_accounts
  add column if not exists auth_id uuid references auth.users(id) on delete cascade,
  add column if not exists google_subject text unique,
  add column if not exists google_email text;
update runlift.member_accounts set auth_id=user_id where google_subject is null and auth_id is null;
alter table runlift.member_accounts drop constraint if exists member_accounts_user_id_fkey,
  drop constraint if exists member_identity;
alter table runlift.member_accounts add constraint member_identity check (
  (auth_id is not null and user_id=auth_id and google_subject is null and google_email is null)
  or (auth_id is null and google_subject is not null and google_email is not null)
);

create table if not exists runlift.google_admin_links (
  user_id bigint primary key references runlift.admin_users on delete cascade,
  subject text unique not null
);
create table if not exists runlift.google_proofs (
  nonce text primary key,
  expires_at timestamptz not null default now()+interval '15 minutes',
  ticket uuid unique,
  subject text
);
create table if not exists runlift.google_member_sessions (
  token uuid primary key default gen_random_uuid(),
  user_id uuid not null references runlift.member_accounts on delete cascade,
  expires_at timestamptz not null default now()+interval '7 days'
);
alter table runlift.google_admin_links enable row level security;
alter table runlift.google_proofs enable row level security;
alter table runlift.google_member_sessions enable row level security;
revoke all on runlift.google_admin_links,runlift.google_proofs,runlift.google_member_sessions
  from public,anon,authenticated,service_role;

-- Called exclusively after signature, audience, nonce and freshness checks.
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
    insert into runlift.member_accounts(user_id,google_subject,google_email)
      values(gen_random_uuid(),p_subject,p_email)
      on conflict (google_subject) do update set google_email=excluded.google_email
      returning user_id into member_id;
    delete from runlift.google_member_sessions where expires_at <= now();
    insert into runlift.google_member_sessions(user_id) values(member_id) returning token into session_id;
    return jsonb_build_object('token',session_id,'user_id',member_id);
  end if;
  return null;
end
$$;
revoke all on function runlift.google_exchange(text,text,text,text) from public,anon,authenticated;
grant execute on function runlift.google_exchange(text,text,text,text) to service_role;

-- Link and recovery both require fresh password verification, including the usual lockout.
create or replace function runlift.google_manage(p_username text,p_password text,p_action text,p_ticket uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  session_id uuid;
  organizer bigint;
  google_id text;
begin
  if p_action='link' then
    select subject into google_id from runlift.google_proofs where ticket=p_ticket and expires_at>now() for update;
    if google_id is null then return jsonb_build_object('error','expired'); end if;
  elsif p_action is distinct from 'unlink' then return null;
  end if;
  session_id := runlift.admin_login(p_username,p_password);
  if session_id is null then return jsonb_build_object('error','password'); end if;
  select user_id into organizer from runlift.admin_sessions where token=session_id;
  if p_action='unlink' then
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
revoke all on function runlift.google_manage(text,text,text,uuid) from public,authenticated,service_role;
grant execute on function runlift.google_manage(text,text,text,uuid) to anon;

-- The private portal implementation takes an identity resolved by one of two
-- independent session checks. Only the wrappers are callable by browsers.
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
  return (to_jsonb(account) - 'google_subject' - 'google_email' - 'auth_id') || jsonb_build_object('email',mail, 'events',runlift.account_events(mail),
    'schedule',coalesce(schedule,'[]'), 'history',coalesce(history,'[]'), 'program',program, 'program_key',fingerprint);
end
$$;
revoke all on function runlift.account_portal(uuid,text,text,jsonb) from public,anon,authenticated,service_role;

create or replace function runlift.member_portal(p_action text, p_data jsonb default '{}')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  mail text;
begin
  select email into mail from auth.users
    where id=uid and email_confirmed_at is not null and deleted_at is null
      and (banned_until is null or banned_until <= now());
  if nullif(mail,'') is null then raise exception 'verification_required'; end if;
  insert into runlift.member_accounts(user_id,auth_id) values(uid,uid) on conflict do nothing;
  if not exists(select 1 from runlift.member_accounts where auth_id=uid) then raise exception 'verification_required'; end if;
  return runlift.account_portal(uid,mail,p_action,p_data);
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
  select s.user_id,m.google_email into uid,mail from runlift.google_member_sessions s
    join runlift.member_accounts m on m.user_id=s.user_id
    where s.token=p_token and s.expires_at>now() and m.google_subject is not null for share of s;
  if uid is null then raise exception 'invalid_token'; end if;
  return runlift.account_portal(uid,mail,p_action,p_data);
end
$$;
revoke all on function runlift.google_member(uuid,text,jsonb) from public,authenticated,service_role;
grant execute on function runlift.google_member(uuid,text,jsonb) to anon;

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
      select m.user_id, m.first_name, m.last_name, m.goal, m.group_status, m.online, m.created_at, coalesce(m.google_email,u.email) as email,
        runlift.account_events(coalesce(m.google_email,u.email)) as events,
        (select count(*) from runlift.member_workouts w where w.user_id=m.user_id and done) as completed
      from runlift.member_accounts m left join auth.users u on u.id=m.auth_id
      where m.google_subject is not null or (u.email_confirmed_at is not null and u.deleted_at is null)
    ) row_data);
end
$$;
revoke all on function runlift.admin_accounts(uuid,uuid,text) from public, anon, authenticated, service_role;
grant execute on function runlift.admin_accounts(uuid,uuid,text) to anon;
commit;
