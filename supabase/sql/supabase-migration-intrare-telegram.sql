-- Intrarea în contul de pe site din botul de Telegram.
--  • Un cont poate exista fără email, cât timp e legat de o persoană din grupul Telegram.
--  • Botul cere un link de unică folosință; site-ul arată al cui e contul și intră după confirmare.
--  • Apartenența la grupul Telegram dă acces la grup pe site. Refuzul unui organizator are prioritate.
--  • Emailul se poate adăuga mai târziu; dacă are deja cont, cele două se unesc cu acordul omului.
--  • Fără email, deciziile organizatorilor ajung prin bot.
-- Pornește de la definițiile din producție (verificate identice pe 22 decembrie 2026).
-- Se poate rula de mai multe ori. Ordine și întoarcere: MIGRATIONS.md.
begin;

alter table runlift.member_accounts drop constraint if exists member_identity;
alter table runlift.member_accounts add constraint member_identity check (
  auth_id is null or (user_id=auth_id and google_subject is null and member_email is null));

-- Refuzul organizatorului, separat de starea cererii: „retras" arăta la fel ca „n-a cerut niciodată".
alter table runlift.member_accounts add column if not exists group_blocked boolean not null default false;
alter table runlift.member_accounts add column if not exists online_blocked boolean not null default false;
with last_decision as (
  select distinct on (e.detaliu->>'user_id', kind) e.detaliu->>'user_id' as user_id, kind, e.detaliu->>'action' as action
  from runlift.admin_events e
  cross join lateral (select case when e.detaliu->>'action' in ('approve','decline','revoke') then 'group'
    when e.detaliu->>'action' in ('enable','disable','decline_online') then 'online' end as kind) k
  where e.tip='member_access' and kind is not null
  order by e.detaliu->>'user_id', kind, e.created_at desc
)
update runlift.member_accounts m set
  group_blocked = m.group_blocked or (m.group_status<>'approved' and (m.group_status='declined' or exists(
    select from last_decision l where l.user_id=m.user_id::text and l.action in ('decline','revoke')))),
  online_blocked = m.online_blocked or (not m.online and (m.online_request='declined' or exists(
    select from last_decision l where l.user_id=m.user_id::text and l.action in ('disable','decline_online'))));

create table if not exists runlift.member_entry_codes (
  telegram_user_id bigint primary key,
  code_hash text not null unique,
  expires_at timestamptz not null
);
create table if not exists runlift.member_access_notices (
  id bigint generated always as identity primary key,
  telegram_user_id bigint not null,
  action text not null,
  created_at timestamptz not null default now(),
  claimed_at timestamptz,
  outcome text check (outcome in ('sent','failed'))
);
do $$ declare t text; begin
  foreach t in array array['member_entry_codes','member_access_notices'] loop
    execute format('alter table runlift.%I enable row level security', t);
    execute format('revoke all on table runlift.%I from public, anon, authenticated, service_role', t);
  end loop;
end $$;

-- ── Accesul la grup: o singură regulă, folosită de toți cititorii ─────────────

create or replace function runlift.telegram_state(uid uuid)
returns text language sql stable security definer set search_path to '' as $$
  select g.state from runlift.member_dashboards d join public.members m on m.id=d.member_id
    join public.telegram_group_memberships g on g.telegram_user_id=m.telegram_user_id where d.user_id=uid
$$;
revoke all on function runlift.telegram_state(uuid) from public, anon, authenticated, service_role;

create or replace function runlift.group_access(uid uuid)
returns boolean language sql stable security definer set search_path to '' as $$
  select not m.group_blocked and case runlift.telegram_state(uid)
      when 'in_group' then true when 'left' then false when 'kicked' then false
      else m.group_status='approved' or m.schedule_access end
    from runlift.member_accounts m where m.user_id=uid
$$;
revoke all on function runlift.group_access(uuid) from public, anon, authenticated, service_role;

create or replace function runlift.copy_site_answers()
returns trigger language plpgsql security definer set search_path to '' as $$
declare r record;
begin
  perform runlift.lock_training_day(new.session_date);
  for r in select d.member_id, a.response from runlift.member_answers a
    join runlift.member_dashboards d on d.user_id=a.user_id
    where a.session_date=new.session_date and d.member_id is not null
      and runlift.group_access(a.user_id)
  loop
    perform runlift.save_site_answer(new.id, r.member_id, r.response);
  end loop;
  delete from runlift.member_answers where session_date=new.session_date
    or session_date < (now() at time zone 'Europe/Chisinau')::date;
  return null;
exception when others then
  raise warning 'copy_site_answers: %', sqlerrm;
  return null;
end $$;

create or replace function runlift.account_dashboard(uid uuid, p_action text, p_data jsonb)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare
  account runlift.member_accounts;
  board runlift.member_dashboards;
  person public.members;
  cfg public.bot_config;
  edition jsonb := runlift.public_config();
  local_now timestamp := now() at time zone 'Europe/Chisinau';
  today date := (now() at time zone 'Europe/Chisinau')::date;
  in_group boolean;
  gone boolean;
  code text;
  target record;
  upcoming jsonb;
  event jsonb;
begin
  select * into account from runlift.member_accounts where user_id=uid;
  insert into runlift.member_dashboards(user_id) values(uid) on conflict do nothing;
  select * into board from runlift.member_dashboards where user_id=uid for update;
  select * into cfg from public.bot_config where id=1;

  if p_action='dash_goal' then
    update runlift.member_dashboards set monthly_goal=(p_data->>'goal')::smallint where user_id=uid returning * into board;
  elsif p_action='dash_result_add' then
    if (p_data->>'done_on')::date not between date '2000-01-01' and today then raise exception 'date_invalid'; end if;
    if (select count(*) from runlift.member_results where user_id=uid) >= 500 then raise exception 'too_many_results'; end if;
    insert into runlift.member_results(user_id,kind,seconds,done_on)
      values(uid,p_data->>'kind',(p_data->>'seconds')::integer,(p_data->>'done_on')::date);
  elsif p_action='dash_result_delete' then
    delete from runlift.member_results where user_id=uid and id=(p_data->>'id')::uuid;
  elsif p_action='dash_link' then
    if board.member_id is not null then raise exception 'already_linked'; end if;
    code := encode(extensions.gen_random_bytes(16),'hex');
    insert into runlift.member_link_codes(user_id,code_hash) values(uid,encode(extensions.digest(code,'sha256'),'hex'))
      on conflict (user_id) do update set code_hash=excluded.code_hash, expires_at=excluded.expires_at;
  elsif p_action='dash_unlink' then
    -- Fără email, Telegramul e singura cale înapoi în cont.
    if account.member_email is null and account.auth_id is null then raise exception 'email_required'; end if;
    -- Refuzul stă pe cont: fără legătură, `/cont` ar deschide altul, cu acces.
    if account.group_blocked then raise exception 'group_blocked'; end if;
    update runlift.member_dashboards set member_id=null, linked_at=null where user_id=uid returning * into board;
    delete from runlift.member_link_codes where user_id=uid;
    delete from runlift.member_answers where user_id=uid;
  elsif p_action='dash_messages' then
    if board.member_id is null then raise exception 'link_required'; end if;
    update public.members set bot_dm_enabled=(p_data->>'on')::boolean where id=board.member_id;
  elsif p_action is null or p_action not in ('dashboard','dash_answer') then
    raise exception 'action_invalid';
  end if;

  -- După acțiune: o deconectare schimbă și accesul.
  gone := runlift.left_group(board.member_id);
  in_group := runlift.group_access(uid);
  select * into person from public.members where id=board.member_id;

  if p_action='dash_answer' then
    if not in_group then raise exception 'group_required'; end if;
    if board.member_id is null then raise exception 'link_required'; end if;
    if p_data->>'response' is null or p_data->>'response' not in ('yes','no') then raise exception 'answer_invalid'; end if;
    perform runlift.lock_training_day((p_data->>'date')::date);
    select * into target from runlift.upcoming_trainings() u where u.session_date=(p_data->>'date')::date;
    if not found or target.status<>'scheduled' then raise exception 'training_unavailable'; end if;
    -- Fără rând încă, răspunsul așteaptă; îl mută triggerul când botul creează ziua.
    if target.id is null then
      insert into runlift.member_answers(user_id,session_date,response) values(uid,target.session_date,p_data->>'response')
        on conflict (user_id,session_date) do update set response=excluded.response, answered_at=now();
    else
      perform runlift.save_site_answer(target.id, board.member_id, p_data->>'response');
    end if;
  end if;

  if in_group then
    -- Prenumele celor care vin le văd doar membrii aprobați, ca în sondajul din grup.
    select jsonb_agg(jsonb_build_object('date',u.session_date,'starts_at',u.starts_at,
        'at',(u.session_date+u.starts_at::time) at time zone 'Europe/Chisinau','location',u.location,
        'status',u.status,'mine',mine.response,'coming',coalesce(c.names,'[]')) order by u.session_date)
      into upcoming
      from (select * from runlift.upcoming_trainings() order by session_date limit 5) u
      left join lateral (
        select a.response from public.attendance a where a.session_id=u.id and a.member_id=board.member_id
        union all
        select w.response from runlift.member_answers w where u.id is null and w.user_id=uid
          and w.session_date=u.session_date and board.member_id is not null
      ) mine on true
      left join lateral (
        select jsonb_agg(split_part(btrim(m.full_name),' ',1) order by v.at) names from (
          select a.member_id, a.responded_at at from public.attendance a where a.session_id=u.id and a.response='yes'
          union all
          select d.member_id, w.answered_at from runlift.member_answers w
            join runlift.member_dashboards d on d.user_id=w.user_id
            where u.id is null and w.session_date=u.session_date and w.response='yes'
              and runlift.group_access(w.user_id)
        ) v join public.members m on m.id=v.member_id
      ) c on true;
  end if;

  if account.events_access and ((edition->>'start')||(edition->>'tz'))::timestamptz
      + (edition->>'durationHours')::numeric * interval '1 hour' > now() then
    event := jsonb_build_object('number',edition->'number','starts_at',((edition->>'start')||(edition->>'tz'))::timestamptz);
  end if;

  return jsonb_build_object(
    'user_id',uid,
    'linked',board.member_id is not null,
    'left_group',gone,
    'telegram_name',person.full_name,
    'member_status',person.status,
    'messages',person.bot_dm_enabled,
    'member_since',case when person.id is null then (account.created_at at time zone 'Europe/Chisinau')::date
      else least(person.join_date,(select min(s.session_date) from public.attendance a join public.training_sessions s on s.id=a.session_id
        where a.member_id=person.id and a.response='yes')) end,
    'goal',board.monthly_goal,
    'upcoming',coalesce(upcoming,'[]'),
    'event',event,
    -- Antrenamentele ținute, cu răspunsul meu: din ele se calculează luna, seria și insignele.
    'trainings',case when person.id is null then '[]'::jsonb else coalesce((
      select jsonb_agg(jsonb_build_object('date',s.session_date,'came',coalesce(a.response='yes',false)) order by s.session_date)
        from public.training_sessions s left join public.attendance a on a.session_id=s.id and a.member_id=person.id
        where s.status<>'cancelled' and s.session_date+s.starts_at <= local_now),'[]') end,
    'results',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'kind',r.kind,'seconds',r.seconds,'done_on',r.done_on)
      order by r.done_on, r.created_at) from runlift.member_results r where r.user_id=uid),'[]'),
    'link',case when code is not null then jsonb_build_object('code',code,
      'bot_username',(select t.bot_username from public.trial_config t where t.id=1)) end);
end $$;

-- Conturile fără email folosesc aceeași sesiune.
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
     and m.user_id=s.user_id
  returning s.user_id, m.member_email into uid, mail;
  if uid is null then raise exception 'invalid_token'; end if;
  if p_action like 'dash%' then return runlift.account_dashboard(uid,p_action,p_data); end if;
  return runlift.account_portal(uid,mail,p_action,p_data);
end $$;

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
  has_group boolean;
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
  elsif p_action='request_online' then
    if nullif(trim(account.first_name),'') is null then raise exception 'name_required'; end if;
    update runlift.member_accounts set online_request='pending'
      where user_id=uid and not online and online_request in ('none','declined') returning * into account;
    if not found then select * into account from runlift.member_accounts where user_id=uid; end if;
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

  has_group := runlift.group_access(uid);
  if has_group then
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
  -- Ediția curentă e deschisă cât timp nu s-a încheiat; toate înscrierile rămân în istoric.
  visible := account.events_access and coalesce(((edition->>'start') || (edition->>'tz'))::timestamptz
    + (edition->>'durationHours')::numeric * interval '1 hour' > now(),false);
  if account.events_access then
    select coalesce(jsonb_agg(e || jsonb_build_object('current',visible and e->>'edition'=edition->>'number')),'[]')
      into registrations from jsonb_array_elements(runlift.account_events(mail)) e;
  end if;
  return (to_jsonb(account) - 'google_subject' - 'member_email' - 'auth_id' - 'group_blocked' - 'online_blocked') || jsonb_build_object('email',mail, 'events',registrations,
    'event_visible',visible or jsonb_array_length(registrations) > 0,'registration_open',visible and
      ((edition->>'registrationDeadline') || (edition->>'tz'))::timestamptz > now(),
    -- Cine are acces prin Telegram apare aprobat; o cerere veche nu mai contează.
    'group_status',case when has_group then 'approved' else account.group_status end,
    'schedule_access',has_group,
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
  if p_action in ('approve','decline','revoke','enable','disable','decline_online','enable_events','disable_events') then
    update runlift.member_accounts set
      group_status=case p_action when 'approve' then 'approved' when 'decline' then 'declined'
        when 'revoke' then 'none' else group_status end,
      schedule_access=case p_action when 'approve' then true when 'revoke' then false when 'decline' then false
        else schedule_access end,
      online=case p_action when 'enable' then true when 'disable' then false else online end,
      online_request=case p_action when 'enable' then 'none' when 'disable' then 'none'
        when 'decline_online' then 'declined' else online_request end,
      -- Refuzul ține și cât timp omul e în grupul Telegram; doar aprobarea îl ridică.
      group_blocked=case when p_action in ('decline','revoke') then true when p_action='approve' then false else group_blocked end,
      online_blocked=case when p_action in ('disable','decline_online') then true when p_action='enable' then false else online_blocked end,
      events_access=case p_action when 'enable_events' then true when 'disable_events' then false else events_access end
    where user_id=p_user and case p_action
      when 'decline' then group_status='pending' when 'revoke' then group_status='approved' or schedule_access or runlift.group_access(user_id)
      when 'approve' then group_status <> 'approved' or group_blocked when 'enable' then not online when 'disable' then online
      when 'decline_online' then online_request='pending' and not online
      when 'enable_events' then not events_access else events_access end;
    if not found then raise exception 'account_changed'; end if;
    perform runlift.sala_jurnal(p_token,'member_access',jsonb_build_object('user_id',p_user,'action',p_action));
    perform runlift.notify_member_access(p_user,p_action);
  elsif p_action is distinct from 'list' then raise exception 'action_invalid'; end if;
  return (select coalesce(jsonb_agg(row_data order by (row_data.group_status='pending' or row_data.online_request='pending') desc,
      row_data.created_at desc),'[]')
    from (
      select m.user_id, m.first_name, m.last_name, m.goal,
        case when a.has_group then 'approved' else m.group_status end as group_status, a.has_group as schedule_access,
        coalesce(a.has_group and a.state='in_group',false) as telegram_access, p.full_name as telegram_name, p.telegram_username, m.online, m.online_request, m.events_access,
        exists(select from runlift.admin_users au where au.member_id=m.user_id) as is_admin,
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
      left join runlift.member_dashboards d on d.user_id=m.user_id
      left join public.members p on p.id=d.member_id
      cross join lateral (select runlift.group_access(m.user_id) as has_group, runlift.telegram_state(m.user_id) as state) a
      where m.auth_id is null or (u.email_confirmed_at is not null and u.deleted_at is null)
    ) row_data);
end
$function$;

create or replace function public.merge_members(keep uuid, remove uuid)
returns void language plpgsql security definer set search_path to 'public' as $function$
DECLARE
  r_tg bigint;
  r_un text;
  r_dm boolean;
BEGIN
  IF keep = remove THEN
    RAISE EXCEPTION 'Nu poți îmbina un membru cu el însuși';
  END IF;

  -- Fără legătura cu Telegram, un cont fără email n-ar mai putea fi deschis de nimeni.
  IF EXISTS (SELECT 1 FROM runlift.member_dashboards WHERE member_id = keep)
     AND EXISTS (SELECT 1 FROM runlift.member_dashboards d JOIN runlift.member_accounts a ON a.user_id = d.user_id
       WHERE d.member_id = remove AND a.member_email IS NULL AND a.auth_id IS NULL) THEN
    RAISE EXCEPTION 'Ambii membri au cont pe site, iar al doilea e fără email. Întâi trebuie adăugat un email în contul lui.';
  END IF;

  SELECT telegram_user_id, telegram_username, bot_dm_enabled
    INTO r_tg, r_un, r_dm
    FROM public.members WHERE id = remove;

  -- Drop duplicate attendance where the kept member already voted that session.
  DELETE FROM public.attendance a
   WHERE a.member_id = remove
     AND EXISTS (
       SELECT 1 FROM public.attendance b
        WHERE b.member_id = keep AND b.session_id = a.session_id
     );
  UPDATE public.attendance SET member_id = keep WHERE member_id = remove;
  UPDATE public.payments   SET member_id = keep WHERE member_id = remove;
  UPDATE runlift.member_dashboards SET member_id = keep WHERE member_id = remove
     AND NOT EXISTS (SELECT 1 FROM runlift.member_dashboards d WHERE d.member_id = keep);

  -- Free the unique telegram id on the removed row before copying it over.
  UPDATE public.members SET telegram_user_id = NULL WHERE id = remove;
  UPDATE public.members k SET
      telegram_user_id  = COALESCE(k.telegram_user_id, r_tg),
      telegram_username = COALESCE(k.telegram_username, r_un),
      bot_dm_enabled    = k.bot_dm_enabled OR COALESCE(r_dm, false)
   WHERE k.id = keep;

  DELETE FROM public.members WHERE id = remove;
END $function$;

-- ── Linkul din bot ────────────────────────────────────────────────────────────

-- Botul a verificat și a înregistrat apartenența; aici decide starea înregistrată.
-- Un singur link activ de persoană: cel nou îl înlocuiește pe cel vechi.
create or replace function public.issue_member_entry(p_telegram_id bigint)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare
  code text := encode(extensions.gen_random_bytes(16),'hex');
begin
  if not exists(select from public.members m where m.telegram_user_id=p_telegram_id and (
      exists(select from runlift.member_dashboards d where d.member_id=m.id)
      or exists(select from public.telegram_group_memberships g where g.telegram_user_id=p_telegram_id and g.state='in_group')))
    then return jsonb_build_object('status','not_member'); end if;
  insert into runlift.member_entry_codes(telegram_user_id,code_hash,expires_at)
    values(p_telegram_id,encode(extensions.digest(code,'sha256'),'hex'),now()+interval '10 minutes')
    on conflict (telegram_user_id) do update set code_hash=excluded.code_hash, expires_at=excluded.expires_at;
  return jsonb_build_object('status','ready','code',code);
end $$;
revoke all on function public.issue_member_entry(bigint) from public, anon, authenticated;
grant execute on function public.issue_member_entry(bigint) to service_role;

-- Fără `p_confirm` doar arată al cui e contul, deci o previzualizare nu consumă linkul.
create or replace function runlift.member_entry(p_code text, p_confirm boolean default false)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare
  telegram bigint;
  person public.members;
  uid uuid;
  session_id uuid;
begin
  select c.telegram_user_id into telegram from runlift.member_entry_codes c
    where c.code_hash=encode(extensions.digest(coalesce(p_code,''),'sha256'),'hex') and c.expires_at>now() for update;
  if found then select * into person from public.members where telegram_user_id=telegram for update; end if;
  if person.id is null then
    return jsonb_build_object('status','expired','bot_username',(select t.bot_username from public.trial_config t where t.id=1));
  end if;
  select d.user_id into uid from runlift.member_dashboards d where d.member_id=person.id;
  if p_confirm is not true then
    return jsonb_build_object('status','confirm','name',coalesce(
      (select nullif(btrim(m.first_name||' '||m.last_name),'') from runlift.member_accounts m where m.user_id=uid), person.full_name));
  end if;
  delete from runlift.member_entry_codes where telegram_user_id=telegram;
  if uid is null then
    if not exists(select from public.telegram_group_memberships g where g.telegram_user_id=telegram and g.state='in_group') then
      return jsonb_build_object('status','not_member');
    end if;
    insert into runlift.member_accounts(user_id,first_name,last_name) values(gen_random_uuid(),
      left(split_part(btrim(person.full_name),' ',1),80),
      left(btrim(substr(btrim(person.full_name),length(split_part(btrim(person.full_name),' ',1))+1)),80)) returning user_id into uid;
    insert into runlift.member_dashboards(user_id,member_id,linked_at) values(uid,person.id,now());
  end if;
  delete from runlift.google_member_sessions where expires_at<=now();
  insert into runlift.google_member_sessions(user_id) values(uid) returning token into session_id;
  return jsonb_build_object('status','open','token',session_id,'user_id',uid);
end $$;
revoke all on function runlift.member_entry(text,boolean) from public, authenticated;
grant execute on function runlift.member_entry(text,boolean) to anon;

-- ── Emailul adăugat din cont ──────────────────────────────────────────────────

-- Doar funcția Edge `member-login` o cheamă. Dovada (`p_proof`) acoperă și sesiunea, deci codul
-- merge numai în sesiunea care l-a cerut. Limitele sunt cele din `password_exchange`.
create or replace function runlift.member_email_exchange(p_action text, p_token uuid, p_email text, p_proof text)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare
  challenge runlift.member_challenges;
  uid uuid;
  other uuid;
  mine runlift.member_accounts;
  kept runlift.member_accounts;
  board runlift.member_dashboards;
  session_id uuid;
begin
  if p_action is null or p_action not in ('attach','attach_confirm','attach_combine') or p_proof is null or p_email is null
    or p_email<>lower(trim(p_email)) or length(p_email) not between 3 and 254 then return null; end if;
  -- Aceeași ordine ca la autentificare: întâi adresa, apoi conturile.
  perform pg_advisory_xact_lock(hashtextextended(p_email, 107));
  select s.user_id into uid from runlift.google_member_sessions s
    where s.token=p_token and s.expires_at>now() and s.created_at>now()-interval '30 days';
  select m.user_id into other from runlift.member_accounts m where lower(m.member_email)=p_email;
  perform 1 from runlift.member_accounts m where m.user_id in (uid,other) order by m.user_id for update;
  select * into mine from runlift.member_accounts m where m.user_id=uid and m.member_email is null and m.auth_id is null;
  if mine.user_id is null then return jsonb_build_object('error','session'); end if;

  insert into runlift.member_challenges(email) values(p_email)
    on conflict(email) do update set touched_at=now() returning * into challenge;
  if p_action='attach' then
    if challenge.sent_at>now()-interval '60 seconds'
      or (challenge.sends_since>now()-interval '1 hour' and challenge.sends>=5) then
      return jsonb_build_object('error','limit');
    end if;
    update runlift.member_challenges set proof=p_proof,purpose='attach',sent_at=now(),guesses=0,
      sends=case when sends_since>now()-interval '1 hour' then sends+1 else 1 end,
      sends_since=case when sends_since>now()-interval '1 hour' then sends_since else now() end
      where email=p_email;
    return jsonb_build_object('mail','attach');
  end if;
  if challenge.proof is null or challenge.purpose is distinct from 'attach' or challenge.guesses>=5
    or challenge.sent_at<=now()-interval '10 minutes' or challenge.proof is distinct from p_proof then
    update runlift.member_challenges set guesses=least(5,guesses+1) where email=p_email;
    return jsonb_build_object('error','code');
  end if;

  if other is null then
    update runlift.member_accounts set member_email=p_email where user_id=uid;
    update runlift.member_challenges set proof=null where email=p_email;
    return jsonb_build_object('status','added');
  end if;
  if exists(select from runlift.member_dashboards d where d.user_id=other and d.member_id is not null) then
    return jsonb_build_object('error','other_telegram'); end if;
  if exists(select from runlift.admin_users a where a.member_id in (uid,other)) then
    return jsonb_build_object('error','organizer'); end if;
  -- Codul rămâne valabil: unirea îl verifică din nou, după acordul omului.
  if p_action='attach_confirm' then return jsonb_build_object('status','exists'); end if;

  -- Rămâne contul cu email: are parola și legătura Google. Celălalt completează doar ce lipsește.
  select * into kept from runlift.member_accounts where user_id=other;
  insert into runlift.member_dashboards(user_id) values(other) on conflict do nothing;
  select * into board from runlift.member_dashboards where user_id=uid;
  update runlift.member_dashboards set member_id=null where user_id=uid;
  update runlift.member_dashboards set member_id=board.member_id, linked_at=board.linked_at,
    monthly_goal=case when monthly_goal=8 then board.monthly_goal else monthly_goal end where user_id=other;
  update runlift.member_results set user_id=other where user_id=uid;
  -- Aceeași zi în ambele: câștigă cea terminată, apoi cea mai nouă.
  delete from runlift.member_workouts k using runlift.member_workouts m
    where k.user_id=other and m.user_id=uid and m.program_key=k.program_key and m.day_index=k.day_index
      and (m.done,m.logged_at)>(k.done,k.logged_at);
  insert into runlift.member_workouts(user_id,program_key,day_index,title,done,note,effort,logged_at)
    select other,program_key,day_index,title,done,note,effort,logged_at from runlift.member_workouts where user_id=uid
    on conflict do nothing;
  insert into runlift.member_answers as k (user_id,session_date,response,answered_at)
    select other,session_date,response,answered_at from runlift.member_answers where user_id=uid
    on conflict (user_id,session_date) do update set response=excluded.response, answered_at=excluded.answered_at
      where excluded.answered_at>k.answered_at;
  update runlift.member_accounts set
    first_name=coalesce(nullif(kept.first_name,''),mine.first_name),
    last_name=coalesce(nullif(kept.last_name,''),mine.last_name),
    goal=coalesce(nullif(kept.goal,''),mine.goal),
    created_at=least(kept.created_at,mine.created_at),
    events_access=kept.events_access and mine.events_access,
    group_blocked=kept.group_blocked or mine.group_blocked,
    online_blocked=kept.online_blocked or mine.online_blocked,
    schedule_access=(kept.schedule_access or mine.schedule_access) and not (kept.group_blocked or mine.group_blocked),
    group_status=case
      when 'approved' in (kept.group_status,mine.group_status) and not (kept.group_blocked or mine.group_blocked) then 'approved'
      when 'pending' in (kept.group_status,mine.group_status) then 'pending'
      when 'declined' in (kept.group_status,mine.group_status) then 'declined' else 'none' end,
    online=(kept.online or mine.online) and not (kept.online_blocked or mine.online_blocked),
    online_request=case
      when (kept.online or mine.online) and not (kept.online_blocked or mine.online_blocked) then 'none'
      when 'pending' in (kept.online_request,mine.online_request) then 'pending'
      when 'declined' in (kept.online_request,mine.online_request) then 'declined' else 'none' end,
    starts_on=case when mine.online and not kept.online then mine.starts_on else kept.starts_on end
    where user_id=other;
  delete from runlift.member_accounts where user_id=uid;
  update runlift.member_challenges set proof=null where email=p_email;
  insert into runlift.google_member_sessions(user_id) values(other) returning token into session_id;
  return jsonb_build_object('status','combined','token',session_id,'user_id',other);
end $$;
revoke all on function runlift.member_email_exchange(text,uuid,text,text) from public, anon, authenticated;
grant execute on function runlift.member_email_exchange(text,uuid,text,text) to service_role;

-- ── Vestea despre decizii ─────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION runlift.notify_member_access(p_user uuid, p_action text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  mail text;
  first text;
  secret text := runlift.broadcast_secret();
begin
  select coalesce(m.member_email,u.email), m.first_name into mail, first
    from runlift.member_accounts m left join auth.users u on u.id=m.auth_id where m.user_id=p_user;
  if nullif(mail,'') is null then
    -- Fără email, vestea o duce botul.
    insert into runlift.member_access_notices(telegram_user_id,action)
      select p.telegram_user_id, p_action from runlift.member_dashboards d join public.members p on p.id=d.member_id
      where d.user_id=p_user and p.telegram_user_id is not null;
    return found;
  end if;
  if secret is null then return false; end if;
  perform net.http_post(
    url := 'https://whyndrjcezmtajbykeil.supabase.co/functions/v1/send-email',
    headers := jsonb_build_object('Content-Type','application/json',
      'apikey','sb_publishable_SR4wCG4ZsSZYAqobBjUF_g_Xx4pRbHh','x-broadcast-secret',secret),
    body := jsonb_build_object('mode','access','email',mail,'prenume',coalesce(first,''),'action',p_action));
  return true;
exception when others then
  return false;
end
$function$;

-- Botul ia câte o veste; odată luată, nu se mai retrimite (Telegram poate livra și după o eroare).
create or replace function runlift.claim_access_notice()
returns jsonb language sql volatile security definer set search_path to '' as $$
  update runlift.member_access_notices set claimed_at=now() where id=(
    select id from runlift.member_access_notices where claimed_at is null order by id for update skip locked limit 1)
  returning jsonb_build_object('id',id,'recipient',telegram_user_id::text,'action',action)
$$;
create or replace function runlift.finish_access_notice(p_id bigint, p_sent boolean)
returns void language sql volatile security definer set search_path to '' as $$
  update runlift.member_access_notices set outcome=case when p_sent then 'sent' else 'failed' end where id=p_id
$$;
revoke all on function runlift.claim_access_notice() from public, anon, authenticated;
revoke all on function runlift.finish_access_notice(bigint,boolean) from public, anon, authenticated;
grant execute on function runlift.claim_access_notice() to service_role;
grant execute on function runlift.finish_access_notice(bigint,boolean) to service_role;

commit;
