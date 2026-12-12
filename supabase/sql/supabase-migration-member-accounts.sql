-- Apply after supabase-migration-hyrox-program.sql. The web account is separate
-- from Telegram membership and the backoffice session.
begin;
-- public.payments belongs to the other app. Stop before making any change
-- until its owner has closed direct client access on the shared project.
do $$
begin
  if exists (
    select 1 from (values ('public.members'), ('public.payments')) as t(name)
      cross join (values ('anon'), ('authenticated')) as r(name)
    where has_table_privilege(r.name, t.name, 'SELECT, INSERT, UPDATE, DELETE')
  ) then raise exception 'member_accounts_require_private_gym_tables'; end if;
end
$$;

create table if not exists runlift.member_accounts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  first_name text not null default '' check (length(first_name) <= 80),
  last_name text not null default '' check (length(last_name) <= 80),
  goal text not null default '' check (length(goal) <= 400),
  group_status text not null default 'none' check (group_status in ('none','pending','approved','declined')),
  online boolean not null default false,
  starts_on date not null default (now() at time zone 'Europe/Chisinau')::date,
  created_at timestamptz not null default now()
);
create table if not exists runlift.member_workouts (
  user_id uuid references runlift.member_accounts on delete cascade,
  program_key text not null,
  day_index integer not null check (day_index between 0 and 167),
  title text not null,
  done boolean not null,
  note text not null check (length(note) <= 1000),
  effort text not null check (effort ~ '^[1-5]?$'),
  logged_at timestamptz not null default now(),
  primary key (user_id, program_key, day_index)
);
alter table runlift.member_accounts enable row level security;
alter table runlift.member_workouts enable row level security;
revoke all on runlift.member_accounts, runlift.member_workouts from public, anon, authenticated, service_role;

-- No alternate anonymous path to the program. Homepage still advertises it.
drop function if exists runlift.public_online_program();

-- Only edition and status are shared with a verified mailbox. A registration
-- may have been submitted by another person, so never import its personal data.
create or replace function runlift.account_events(p_email text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(e order by e.edition desc), '[]') from (
    select editie as edition, case when renuntat_la is null then 'registered' else 'withdrawn' end as status
      from runlift.registrations where lower(trim(email))=lower(trim(p_email)) and deleted_at is null
    union all
    select editie, 'waiting' from runlift.event_waitlist
      where lower(trim(email))=lower(trim(p_email)) and deleted_at is null
  ) e
$$;
revoke all on function runlift.account_events(text) from public, anon, authenticated, service_role;

create or replace function runlift.member_portal(p_action text, p_data jsonb default '{}')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  mail text;
  account runlift.member_accounts;
  program jsonb;
  fingerprint text;
  idx integer;
  workout jsonb;
  schedule jsonb;
  history jsonb;
  today date := (now() at time zone 'Europe/Chisinau')::date;
begin
  select email into mail from auth.users
    where id=uid and email_confirmed_at is not null and deleted_at is null
      and (banned_until is null or banned_until <= now());
  if nullif(mail,'') is null then raise exception 'verification_required'; end if;
  insert into runlift.member_accounts(user_id) values(uid) on conflict do nothing;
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
  return to_jsonb(account) || jsonb_build_object('email',mail, 'events',runlift.account_events(mail),
    'schedule',coalesce(schedule,'[]'), 'history',coalesce(history,'[]'), 'program',program, 'program_key',fingerprint);
end
$$;
revoke all on function runlift.member_portal(text,jsonb) from public, anon, authenticated, service_role;
grant execute on function runlift.member_portal(text,jsonb) to authenticated;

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
      select m.user_id, m.first_name, m.last_name, m.goal, m.group_status, m.online, m.created_at, u.email,
        runlift.account_events(u.email) as events,
        (select count(*) from runlift.member_workouts w where w.user_id=m.user_id and done) as completed
      from runlift.member_accounts m join auth.users u on u.id=m.user_id
      where u.email_confirmed_at is not null and u.deleted_at is null
    ) row_data);
end
$$;
revoke all on function runlift.admin_accounts(uuid,uuid,text) from public, anon, authenticated, service_role;
grant execute on function runlift.admin_accounts(uuid,uuid,text) to anon, authenticated;
commit;
